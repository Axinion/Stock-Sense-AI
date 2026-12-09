from concurrent.futures import ThreadPoolExecutor

import pytest
from persistence.database import get_db, init_db
from persistence.ledger import calculate_pnl


def trade(action="BUY", qty=10, px=100, day="2026-01-02", **extra):
    return {
        "ticker": "AAPL",
        "action": action,
        "quantity": qty,
        "price_per_share": px,
        "date": day,
        **extra,
    }


def test_fifo_partial_and_fees():
    rows = [
        trade(fees=2, id=1),
        trade(qty=5, px=120, id=2),
        trade("SELL", 12, 150, fees=3, id=3),
    ]
    p = calculate_pnl(rows, {"AAPL": 160})["positions"][0]
    assert p["net_quantity"] == 3 and p["total_invested"] == 360
    assert p["realized_pnl"] == 555 and p["unrealized_pnl"] == 120


def test_fractional_full_exit():
    p = calculate_pnl(
        [trade(qty="0.3", px="0.1", id=1), trade("SELL", "0.3", "0.2", id=2)], {}
    )["positions"][0]
    assert p["net_quantity"] == 0 and p["realized_pnl"] == 0.03
    assert p["unrealized_pnl"] == 0


def test_missing_valuation():
    p = calculate_pnl([trade()], {})["positions"][0]
    assert (
        p["current_value"] is None
        and p["total_pnl"] is None
        and p["unrealized_pnl"] is None
    )


def test_oversell_rejected():
    with pytest.raises(ValueError):
        calculate_pnl([trade("SELL")], {})


def test_same_time_ordering():
    with pytest.raises(ValueError):
        calculate_pnl([trade(id=2), trade("SELL", id=1)], {})


def test_crud_replay_and_rollback(client):
    one = client.post("/api/journal/trades", json=trade()).json()["trade"]
    sell = client.post("/api/journal/trades", json=trade("SELL", 5, 110)).json()[
        "trade"
    ]
    assert (
        client.put(f"/api/journal/trades/{one['id']}", json={"quantity": 4}).status_code
        == 409
    )
    assert client.delete(f"/api/journal/trades/{one['id']}").status_code == 409
    assert client.get(f"/api/journal/trades/{one['id']}").json()["quantity"] == 10
    assert client.delete(f"/api/journal/trades/{sell['id']}").status_code == 200
    assert client.delete(f"/api/journal/trades/{one['id']}").status_code == 200


@pytest.mark.parametrize(
    "field,value",
    [
        ("quantity", "NaN"),
        ("price_per_share", "Infinity"),
        ("quantity", -1),
        ("fees", -1),
        ("date", "2099-01-01"),
        ("date", "2026-02-30"),
        ("action", "SHORT"),
        ("ticker", "../AAPL"),
    ],
)
def test_invalid_trade(client, field, value):
    assert (
        client.post(
            "/api/journal/trades",
            json=trade(**{field: value})
            if field not in {"quantity", "price_per_share", "action", "date"}
            else (trade() | {field: value}),
        ).status_code
        == 422
    )


def test_concurrent_sell_serialization(client):
    client.post("/api/journal/trades", json=trade(qty=10))
    with ThreadPoolExecutor(2) as pool:
        codes = list(
            pool.map(
                lambda _: client.post(
                    "/api/journal/trades", json=trade("SELL", 6)
                ).status_code,
                range(2),
            )
        )
    assert sorted(codes) == [200, 409]


def test_watchlist_and_persistence(client):
    assert client.post("/api/journal/watchlist/BRK-B").status_code == 200
    init_db()
    assert client.get("/api/journal/watchlist").json() == ["BRK-B"]
    assert not client.post("/api/journal/watchlist/BRK-B").json()["success"]
    assert client.delete("/api/journal/watchlist/BRK-B").json()["success"]


def test_csv_injection_and_bulk_confirmation(client):
    client.post("/api/journal/trades", json=trade(notes=' =HYPERLINK("bad")'))
    assert "' =HYPERLINK" in client.get("/api/journal/export").text
    assert client.delete("/api/journal/trades/all").status_code == 409
    assert (
        client.delete(
            "/api/journal/trades/all", headers={"X-Confirm-Delete": "all trades"}
        ).json()["deleted"]
        == 1
    )


def test_legacy_migration_and_backup(tmp_path):
    import json
    import sqlite3

    old = sqlite3.connect(tmp_path / "journal.db")
    old.execute(
        "CREATE TABLE trades(id INTEGER PRIMARY KEY,ticker TEXT,action TEXT,date TEXT,quantity REAL,price_per_share REAL,total_cost REAL,notes TEXT,created_at TEXT,updated_at TEXT)"
    )
    old.execute(
        "INSERT INTO trades VALUES(1,'AAPL','BUY','2026-01-02',1,100,100,'kept','x','x')"
    )
    old.commit()
    old.close()
    (tmp_path / "watchlist.json").write_text(json.dumps(["aapl", "AAPL", "BRK-B"]))
    init_db()
    init_db()
    conn = get_db()
    try:
        assert conn.execute("SELECT COUNT(*) FROM trades").fetchone()[0] == 1
        assert conn.execute("SELECT COUNT(*) FROM watchlist").fetchone()[0] == 2
        assert conn.execute("PRAGMA user_version").fetchone()[0] == 1
    finally:
        conn.close()
    assert (tmp_path / "journal.pre-v1.backup.db").exists()
    assert (tmp_path / "watchlist.json").exists()


def test_portfolio_history_holiday_unknown(client):
    client.post("/api/journal/trades", json=trade(day="2026-07-04"))
    payload = client.get("/api/journal/portfolio/history").json()
    assert payload["history"][0]["value"] is None


def test_backend_restart_preserves_journal_and_watchlist():
    from fastapi.testclient import TestClient
    from main import create_app

    with TestClient(create_app()) as first:
        assert (
            first.post(
                "/api/journal/trades", json=trade(notes="restart fixture")
            ).status_code
            == 200
        )
        assert first.post("/api/journal/watchlist/AAPL").status_code == 200
    with TestClient(create_app()) as second:
        assert (
            second.get("/api/journal/trades").json()["trades"][0]["notes"]
            == "restart fixture"
        )
        assert second.get("/api/journal/watchlist").json() == ["AAPL"]
        assert second.get("/health/ready").status_code == 200


def test_backup_restore_roundtrip(client, tmp_path, monkeypatch):
    import sqlite3

    from config import settings
    from persistence.database import get_db

    client.post("/api/journal/trades", json=trade(notes="backup fixture"))
    client.post("/api/journal/watchlist/BRK-B")
    restored = tmp_path / "restored"
    restored.mkdir()
    source = get_db()
    target = sqlite3.connect(restored / "journal.db")
    try:
        source.backup(target)
    finally:
        source.close()
        target.close()
    monkeypatch.setattr(settings, "data_dir", restored)
    init_db()
    assert (
        client.get("/api/journal/trades").json()["trades"][0]["notes"]
        == "backup fixture"
    )
    assert client.get("/api/journal/watchlist").json() == ["BRK-B"]
    assert client.get("/health/ready").status_code == 200
