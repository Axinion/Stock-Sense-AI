import httpx
import pytest
from config import settings
from services import news


def test_freenewsapi_uses_own_key_and_normalizes_headlines(monkeypatch):
    monkeypatch.setattr(settings, "demo", False)
    monkeypatch.setattr(settings, "news_provider", "freenewsapi")
    monkeypatch.setenv("FREENEWSAPI_API_KEY", "test-free-key")
    monkeypatch.setenv("NEWS_API_KEY", "test-other-provider-key")
    original = httpx.Client
    requests = []

    def respond(request):
        requests.append(request)
        assert request.url.host == "api.freenewsapi.io"
        assert request.headers["x-api-key"] == "test-free-key"
        assert request.url.params["in_title"] == "Apple"
        assert "q" not in request.url.params
        return httpx.Response(
            200,
            json={
                "data": [
                    {
                        "uuid": "example",
                        "title": "Apple announces results",
                        "publisher": "Example publisher",
                        "published_at": "2026-01-02T00:00:00Z",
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
    rows = news.fetch_articles("AAPL", 1)
    assert len(requests) == len(rows) == 1
    assert rows[0]["source"] == "Example publisher"
    assert rows[0]["published_at"] == "2026-01-02T00:00:00+00:00"
    assert rows[0]["url"] is None
    assert rows[0]["ticker_relevance"] == "matched_entity_alias"
    assert rows[0]["simulated"] is False


def test_freenewsapi_never_uses_newsapi_key(monkeypatch):
    monkeypatch.setattr(settings, "demo", False)
    monkeypatch.setattr(settings, "news_provider", "freenewsapi")
    monkeypatch.delenv("FREENEWSAPI_API_KEY", raising=False)
    monkeypatch.setenv("NEWS_API_KEY", "test-other-provider-key")
    assert news.fetch_articles("AAPL", 10) == []


def test_news_provider_error_never_falls_back_to_demo(monkeypatch):
    monkeypatch.setattr(settings, "demo", False)
    monkeypatch.setattr(settings, "news_provider", "freenewsapi")
    monkeypatch.setenv("FREENEWSAPI_API_KEY", "test-key")
    original = httpx.Client
    monkeypatch.setattr(
        httpx,
        "Client",
        lambda **kw: original(
            **kw, transport=httpx.MockTransport(lambda r: httpx.Response(429))
        ),
    )
    with pytest.raises(RuntimeError, match="News provider unavailable"):
        news.fetch_articles("AAPL", 10)
    result = news.get_aggregate("AAPL", 10)
    assert result["articles"] == []
    assert result["simulated"] is False
