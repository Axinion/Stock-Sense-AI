from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from config import settings
from runtime import settings as runtime


def test_mode_isolation_and_default_restoration(client):
    demo = {"X-StockSense-Mode": "demo"}
    live = {"X-StockSense-Mode": "market"}
    assert client.get("/api/config", headers=live).json()["demo"] is False
    assert client.get("/api/config", headers=demo).json()["demo"] is True
    assert settings.demo is True
    assert client.get("/api/config").json()["demo"] is True
    assert client.post("/api/journal/watchlist/AAPL", headers=demo).status_code == 200
    assert client.get("/api/journal/watchlist", headers=live).json() == []
    client.post("/api/journal/watchlist/MSFT", headers=live)
    assert client.get("/api/journal/watchlist", headers=demo).json() == ["AAPL"]
    assert client.get("/api/journal/watchlist", headers=live).json() == ["MSFT"]
    assert (
        client.get("/api/config", headers={"X-StockSense-Mode": "invalid"}).status_code
        == 400
    )


def test_concurrent_modes_never_mix(client):
    barrier = Barrier(2)

    @client.app.get("/mode-probe")
    def probe():
        before = runtime.demo
        barrier.wait(timeout=5)
        return {"simulated": runtime.demo, "unchanged": before == runtime.demo}

    def fetch(mode):
        return client.get("/mode-probe", headers={"X-StockSense-Mode": mode})

    with ThreadPoolExecutor(2) as pool:
        demo, live = list(pool.map(fetch, ["demo", "market"]))
    assert demo.json() == {"simulated": True, "unchanged": True}
    assert live.json() == {"simulated": False, "unchanged": True}


def test_public_instance_cannot_leave_demo(client, monkeypatch):
    monkeypatch.setattr(settings, "public", True)
    headers = {"X-StockSense-Mode": "market"}
    config = client.get("/api/config", headers=headers).json()
    assert config["demo"] is True
    assert config["mode_switch_allowed"] is False
    assert client.get("/api/stocks/quote/AAPL", headers=headers).status_code == 403


def test_mode_directories_and_training_policy(client, monkeypatch):
    monkeypatch.setattr(settings, "training_enabled", True)
    assert client.get("/api/config").json()["training_enabled"] is True
    assert (
        client.get("/api/config", headers={"X-StockSense-Mode": "market"}).json()[
            "training_enabled"
        ]
        is False
    )
    monkeypatch.setattr(settings, "demo", False)
    assert (
        client.get("/api/config", headers={"X-StockSense-Mode": "demo"}).json()["demo"]
        is True
    )
    assert (settings.data_dir / "demo" / "journal.db").exists()
