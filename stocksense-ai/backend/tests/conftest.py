import socket

import pytest
from config import settings
from fastapi.testclient import TestClient
from services.market import market, synthetic
from services.news import cache


@pytest.fixture(autouse=True)
def isolated(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "data_dir", tmp_path)
    monkeypatch.setattr(settings, "demo", True)
    monkeypatch.setattr(settings, "public", False)
    monkeypatch.setattr(settings, "training_enabled", False)
    monkeypatch.setattr(settings, "news_provider", "newsapi")
    for key in (
        "NEWS_API_KEY",
        "FREENEWSAPI_API_KEY",
        "GROQ_API_KEY",
        "ALPHAI_API_KEY",
    ):
        monkeypatch.delenv(key, raising=False)
    from services.movers import cache as movers_cache
    from services.movers import news_cache
    from services.opportunities import cache as opportunities_cache
    from services.opportunities import reaction_cache

    opportunities_cache.clear()
    reaction_cache.clear()
    movers_cache.clear()
    news_cache.clear()
    market.cache.clear()
    cache.clear()

    def forbidden(*args, **kwargs):
        raise AssertionError("Network forbidden in offline tests")

    monkeypatch.setattr(socket.socket, "connect", forbidden)


@pytest.fixture
def client():
    from main import create_app

    with TestClient(create_app()) as c:
        yield c


@pytest.fixture
def raw():
    return synthetic("AAPL").iloc[:600]
