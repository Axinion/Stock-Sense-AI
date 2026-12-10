from datetime import timedelta

import httpx
import pandas as pd
import pytest
from config import settings
from services import opportunities as op


def article(symbol="TEST", side="bullish", uid="one", hours=1, **extra):
    return {
        "id": uid,
        "story_id": uid,
        "symbol": symbol,
        "company_name": symbol,
        "title": f"{symbol} catalyst {uid}",
        "url": None,
        "publisher": "Fixture",
        "published_at": (op.utcnow() - timedelta(hours=hours)).isoformat(),
        "category": "earnings",
        "direction": side,
        "relevance": 9,
        "confidence": "high",
        "reasoning": "Fixture interpretation",
        "analysis_source": "test",
        **extra,
    }


def alphai_row(title="Target acquisition agreement", **extra):
    return {
        "original": {
            "uid": "story1",
            "title": title,
            "url": "https://example.com/story",
            "source_domain": "example.com",
            "time_published": op.utcnow().isoformat(),
        },
        "enrichment": {
            "relevance_score": 9,
            "category": "mergers_acquisitions",
            "ai_trading_insights": {
                "ticker_analysis": [
                    {
                        "ticker": "TARG",
                        "impact_analysis": {
                            "sentiment": "positive",
                            "confidence": "high",
                            "reasoning": "Target receives an offer",
                        },
                    },
                    {
                        "ticker": "BUYR",
                        "impact_analysis": {
                            "sentiment": "negative",
                            "confidence": "medium",
                            "reasoning": "Buyer assumes financing burden",
                        },
                    },
                    {"ticker": "BTC-USD", "impact_analysis": {"sentiment": "positive"}},
                    {
                        "ticker": "005930.KS",
                        "impact_analysis": {"sentiment": "positive"},
                    },
                ]
            },
        },
        **extra,
    }


def test_per_ticker_impact_and_crypto_foreign_exclusion():
    rows = op.normalize_alphai([alphai_row()])
    assert [(r["symbol"], r["direction"]) for r in rows] == [
        ("TARG", "bullish"),
        ("BUYR", "bearish"),
    ]
    assert rows[0]["url"] == "https://example.com/story"
    assert "unverified" in rows[0]["analysis_source"]


def test_meetings_and_neutral_articles_do_not_become_directions():
    row = alphai_row("Target schedules annual meeting")
    assert op.normalize_alphai([row]) == []
    row = alphai_row()
    for analysis in row["enrichment"]["ai_trading_insights"]["ticker_analysis"]:
        analysis["impact_analysis"]["sentiment"] = "neutral"
    assert op.normalize_alphai([row]) == []


def test_duplicates_do_not_inflate_score_and_old_future_news_excluded():
    now = op.utcnow()
    base = article()
    once, _, _ = op.rank_articles([base], 48, now)
    duplicate = {**base, "id": "reprint", "title": "Reprinted same story"}
    ranked, count, _ = op.rank_articles(
        [
            base,
            duplicate,
            article("OLD", uid="old", hours=100),
            article("FUT", uid="future", hours=-1),
        ],
        48,
        now,
    )
    assert count == 1
    assert ranked["bullish"][0]["score"] == once["bullish"][0]["score"]
    assert ranked["bullish"][0]["supporting_count"] == 1


def test_conflicting_news_does_not_put_same_symbol_on_both_sides():
    now = op.utcnow()
    rows = [article(uid="positive"), article(side="bearish", uid="negative")]
    ranked, count, mixed = op.rank_articles(rows, 48, now)
    assert count == 1 and mixed == ["TEST"]
    assert ranked == {"bullish": [], "bearish": []}


def test_rankings_are_capped_deterministic_and_freshness_decays():
    now = op.utcnow()
    rows = [article("T" + str(i), uid=str(i), hours=i + 1) for i in range(9)]
    ranked, _, _ = op.rank_articles(rows, 48, now)
    assert len(ranked["bullish"]) == 5 and not ranked["bearish"]
    assert ranked["bullish"][0]["symbol"] == "T0"
    assert all(0 <= r["score"] <= 100 for r in ranked["bullish"])
    assert [
        r["symbol"]
        for r in op.rank_articles(list(reversed(rows)), 48, now)[0]["bullish"]
    ] == [r["symbol"] for r in ranked["bullish"]]


def test_yahoo_fallback_is_conservative_about_entities_and_event_roles():
    def row(title, tickers):
        return {
            "title": title,
            "relatedTickers": tickers,
            "providerPublishTime": op.utcnow().timestamp(),
        }

    rows = op.normalize_yahoo(
        [
            row("Firm raises guidance", ["ABC"]),
            row("Firm raises guidance", ["ABC", "DEF"]),
            row("Buyer acquires Target", ["BUY"]),
            row("Firm schedules investor meeting", ["MEET"]),
            row("Firm raises guidance but cuts outlook", ["MIX"]),
        ]
    )
    assert len(rows) == 1 and rows[0]["symbol"] == "ABC"
    assert rows[0]["confidence"] == "low"


def test_alphai_pagination_auth_and_budget(monkeypatch):
    monkeypatch.setenv("ALPHAI_API_KEY", "fake-test-key")
    requests = []
    original = httpx.Client

    def respond(request):
        requests.append(request)
        assert request.url.host == "api.alphai.io"
        assert request.headers["authorization"] == "Bearer fake-test-key"
        assert "fake-test-key" not in str(request.url)
        return httpx.Response(
            200, json={"results": [alphai_row()], "next_cursor": "more"}
        )

    monkeypatch.setattr(
        httpx,
        "Client",
        lambda **kw: original(**kw, transport=httpx.MockTransport(respond)),
    )
    rows, truncated = op.read_alphai(48)
    assert len(requests) == len(rows) == 2 and truncated
    assert requests[1].url.params["cursor"] == "more"
    assert op.app_usage()[1]["calls"] == 2


def test_persistent_budget_caps_requests(monkeypatch):
    path, data = op.app_usage()
    path.write_text('{"day":"' + str(op.utcnow().date()) + '","calls":89}')
    op.reserve_alphai_call()
    with pytest.raises(op.FeedUnavailable, match="budget exhausted"):
        op.reserve_alphai_call()
    assert op.app_usage()[1]["calls"] == 90


def test_source_failure_never_silently_falls_back_or_fills_candidates(monkeypatch):
    monkeypatch.setattr(settings, "demo", False)
    monkeypatch.setenv("ALPHAI_API_KEY", "fake-test-key")

    def fail(*args):
        raise op.FeedUnavailable("AlphAI quota/rate limit reached.")

    monkeypatch.setattr(op, "read_alphai", fail)
    monkeypatch.setattr(op, "read_yahoo", lambda: pytest.fail("Unexpected fallback"))
    result = op.get_opportunities()
    assert result["status"] == "unavailable"
    assert (
        result["source"] == "alphai" and not result["bullish"] and not result["bearish"]
    )
    assert not result["simulated"]
    op.cache.clear()
    monkeypatch.delenv("ALPHAI_API_KEY")
    assert op.get_opportunities(source="alphai")["status"] == "needs_configuration"


def test_unauthorized_and_empty_feed(monkeypatch):
    monkeypatch.setenv("ALPHAI_API_KEY", "fake-test-key")
    original = httpx.Client
    monkeypatch.setattr(
        httpx,
        "Client",
        lambda **kw: original(
            **kw, transport=httpx.MockTransport(lambda r: httpx.Response(401))
        ),
    )
    with pytest.raises(op.FeedUnavailable, match="rejected access"):
        op.read_alphai(24)
    monkeypatch.setattr(settings, "demo", False)
    monkeypatch.setattr(op, "read_alphai", lambda *a: ([], False))
    result = op.get_opportunities()
    assert result["status"] == "empty" and result["scanned_articles"] == 0


def test_reaction_uses_only_completed_bars_before_and_after_publication(monkeypatch):
    monkeypatch.setattr(settings, "demo", False)
    now = op.utcnow().replace(second=0, microsecond=0)
    index = pd.DatetimeIndex(
        [
            now - timedelta(minutes=90),
            now - timedelta(minutes=60),
            now - timedelta(minutes=30),
            now - timedelta(minutes=2),
        ]
    )
    frame = pd.DataFrame({"Close": [100, 105, 110, 999]}, index=index)

    class Ticker:
        def history(self, **kwargs):
            return frame

    monkeypatch.setattr(op.market, "ticker", lambda s: Ticker())
    result = op.price_reaction("TEST", now - timedelta(minutes=55))
    # -60 minute bar ended at -45, after publication; baseline must be the -90 bar.
    assert result["status"] == "available" and result["before_price"] == 100
    assert result["latest_price"] == 110 and result["change_pct"] == 10
    with pytest.raises(ValueError):
        op.price_reaction("TEST", now.replace(tzinfo=None))
    with pytest.raises(ValueError):
        op.price_reaction("TEST", now + timedelta(hours=1))


def test_demo_and_route_validation(client):
    result = client.get("/api/opportunities?hours=48").json()
    assert result["simulated"] and len(result["bullish"]) == len(result["bearish"]) == 5
    assert "not a probability" in result["score_type"]
    assert client.get("/api/opportunities?hours=200").status_code == 422
    assert client.get("/api/opportunities?source=unknown").status_code == 422
    at = op.utcnow().isoformat()
    assert client.get(
        "/api/opportunities/POSA/reaction", params={"published_at": at}
    ).json()["simulated"]
