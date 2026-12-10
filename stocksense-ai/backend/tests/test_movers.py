from datetime import datetime, timedelta, timezone

import httpx
from config import settings
from services import movers, news


def row(symbol, pct, date, price=5, volume=20000):
    stamp = datetime.fromisoformat(str(date) + "T10:00:00+00:00").timestamp()
    return {"d": [symbol, symbol + " Inc.", price, pct, volume, stamp, "USD"]}


def test_session_dates_preopen_weekend_and_holiday():
    now = datetime(2026, 12, 9, 12, tzinfo=timezone.utc)
    assert str(movers.session_date("premarket", now)) == "2026-12-09"
    assert str(movers.session_date("regular", now)) == "2026-12-08"
    assert (
        str(
            movers.session_date(
                "premarket", datetime(2026, 12, 6, 15, tzinfo=timezone.utc)
            )
        )
        == "2026-12-04"
    )
    assert (
        str(
            movers.session_date(
                "regular", datetime(2026, 12, 25, 15, tzinfo=timezone.utc)
            )
        )
        == "2026-12-24"
    )


def test_rankings_reject_stale_bad_rows_and_keep_five(monkeypatch):
    monkeypatch.setattr(settings, "demo", False)
    date = datetime.now(timezone.utc).date() - timedelta(days=3)
    monkeypatch.setattr(movers, "session_date", lambda session: date)

    def scan(session, ascending, day, minimum, volume):
        sign = -1 if ascending else 1
        rows = [row("T" + str(i), sign * i, day) for i in range(1, 9)]
        return rows + [
            row("BAD", float("nan"), day),
            row("STALE", 1000, day - timedelta(days=1)),
            row("PENNY", 1000, day, price=0.1),
            row("THIN", 1000, day, volume=1),
            row("T8", sign * 8, day),
        ]

    monkeypatch.setattr(movers, "scan", scan)
    result = movers.get_movers()
    assert [r["change_pct"] for r in result["gainers"]] == [8, 7, 6, 5, 4]
    assert [r["change_pct"] for r in result["losers"]] == [-8, -7, -6, -5, -4]
    assert not result["simulated"]


def test_scanner_payload_uses_requested_session_and_date(monkeypatch):
    requests = []
    original = httpx.Client

    def respond(request):
        requests.append(request)
        return httpx.Response(200, json={"data": []})

    monkeypatch.setattr(
        httpx,
        "Client",
        lambda **kw: original(**kw, transport=httpx.MockTransport(respond)),
    )
    date = datetime.now(timezone.utc).date()
    movers.scan("premarket", False, date, 1, 10000)
    import json

    payload = json.loads(requests[0].content)
    assert payload["sort"]["sortBy"] == "premarket_change"
    assert "premarket_time" in payload["columns"]
    assert any(f["left"] == "premarket_time" for f in payload["filter"])
    assert payload["range"] == [0, 50]


def test_unavailable_and_empty_never_substitute_demo(monkeypatch):
    monkeypatch.setattr(settings, "demo", False)

    def fail(*a):
        raise RuntimeError("provider failure")

    monkeypatch.setattr(movers, "scan", fail)
    result = movers.get_movers()
    assert (
        result["status"] == "unavailable"
        and not result["gainers"]
        and not result["simulated"]
    )
    movers.cache.clear()
    monkeypatch.setattr(movers, "scan", lambda *a: [])
    assert movers.get_movers()["status"] == "empty"


def test_news_context_filters_old_headlines_and_admits_uncertainty(monkeypatch):
    monkeypatch.setattr(settings, "demo", False)
    now = datetime.now(timezone.utc)
    articles = [
        {
            "id": "N1",
            "title": "Example clinical trial update",
            "published_at": now.isoformat(),
        },
        {
            "id": "N2",
            "title": "Example earnings from last year",
            "published_at": (now - timedelta(days=100)).isoformat(),
        },
    ]
    monkeypatch.setattr(movers, "fetch_articles", lambda *a, **kw: articles)
    result = movers.company_news("TEST", "Example Inc.")
    assert [a["id"] for a in result["articles"]] == ["N1"]
    assert result["possible_catalysts"] == [
        {"topic": "Clinical / regulatory update", "article_ids": ["N1"]}
    ]
    assert "does not establish" in result["explanation"]


def test_arbitrary_company_names_use_company_search(monkeypatch):
    monkeypatch.setattr(settings, "demo", False)
    monkeypatch.setattr(settings, "news_provider", "freenewsapi")
    monkeypatch.setenv("FREENEWSAPI_API_KEY", "test-placeholder")
    original = httpx.Client

    def respond(request):
        assert request.url.params["in_title"] == "Example Therapeutics"
        return httpx.Response(
            200,
            json={
                "data": [
                    {
                        "title": "Example Therapeutics announces clinical trial",
                        "publisher": "Fixture",
                        "published_at": datetime.now(timezone.utc).isoformat(),
                    }
                ]
            },
        )

    monkeypatch.setattr(
        httpx,
        "Client",
        lambda **kw: original(**kw, transport=httpx.MockTransport(respond)),
    )
    monkeypatch.setattr(
        news, "score_batch", lambda texts: [{"status": "unavailable"} for _ in texts]
    )
    rows = news.fetch_articles("EXMP", 5, company_name="Example Therapeutics, Inc.")
    assert rows[0]["ticker_relevance"] == "matched_entity_alias"


def test_movers_routes_demo_and_validations(client):
    response = client.get("/api/stocks/movers?session=premarket")
    assert response.status_code == 200
    data = response.json()
    assert data["simulated"] and len(data["gainers"]) == len(data["losers"]) == 5
    assert client.get("/api/stocks/movers?session=overnight").status_code == 422
    assert client.get("/api/stocks/movers?min_price=-1").status_code == 422
    assert client.get("/api/stocks/movers/AAPL/news?name=Apple").status_code == 200
