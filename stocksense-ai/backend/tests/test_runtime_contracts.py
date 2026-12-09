import asyncio
import json
from types import SimpleNamespace

import httpx
import numpy as np
import pytest
from config import settings
from models.evaluation import evaluate
from models.features import FEATURES, dataset
from models.price_predictor import _prediction_cache, predict
from models.registry import promote, save
from services import chat, news
from services.market import MarketUnavailable, Provider, market


def test_full_evaluation_protocol_and_immutable_outputs(raw, tmp_path):
    report, model = evaluate(
        raw,
        "AAPL",
        source="test-only synthetic",
        simulated=True,
        output=tmp_path / "run",
    )
    assert len(report["folds"]) == 3
    assert report["simulated"]
    assert (
        report["holdout"]["boundaries"]["fit_target_end"]
        < report["holdout"]["boundaries"]["calibration_start"]
    )
    for fold in report["folds"]:
        assert fold["max_train_target"] < fold["validation_start"]
        assert (
            fold["metrics"]["class_prior"]["samples"]
            == fold["metrics"]["xgboost"]["samples"]
        )
    assert (tmp_path / "run" / "AAPL-predictions.csv").is_file()
    assert (tmp_path / "run" / "AAPL-reliability.svg").is_file()
    with pytest.raises(FileExistsError):
        evaluate(
            raw, "AAPL", source="test fixture", simulated=True, output=tmp_path / "run"
        )
    with pytest.raises(ValueError):
        evaluate(raw.iloc[:100], "AAPL", source="test fixture", simulated=True)


def test_live_inference_registry_and_cache(raw, monkeypatch):
    from xgboost import XGBClassifier

    d = dataset(raw)
    model = XGBClassifier(n_estimators=2, n_jobs=1).fit(
        d[FEATURES], d.target.astype(int) + 1
    )
    report = {
        "temperature": 1.0,
        "simulated": False,
        "data_manifest": {"start": str(raw.index[0])},
        "holdout": {
            "start": "test fixture",
            "end": "test fixture",
            "metrics": {
                "xgboost_calibrated": {"accuracy": 0.3},
                "majority": {"accuracy": 0.4},
            },
        },
    }
    meta = save("AAPL", model, report)
    promote("AAPL", meta["version"], allow_experimental=True)
    monkeypatch.setattr(settings, "demo", False)
    monkeypatch.setattr(market, "history", lambda *a, **kw: raw.copy())
    _prediction_cache.clear()
    result = predict("AAPL")
    assert result["model_version"] == meta["version"]
    assert np.isclose(sum(result["probabilities"].values()), 1)
    assert predict("AAPL")["prediction_cache_hit"]
    shifted = raw.iloc[1:].copy()
    monkeypatch.setattr(market, "history", lambda *a, **kw: shifted)
    with pytest.raises(ValueError, match="history origins differ"):
        predict("AAPL")
    bad = raw.copy()
    bad.iloc[-25:, 4] = 0
    monkeypatch.setattr(market, "history", lambda *a, **kw: bad.copy())
    with pytest.raises(ValueError):
        predict("AAPL")


def test_live_provider_coalescing_and_outage(raw, monkeypatch):
    import yfinance as yf

    monkeypatch.setattr(settings, "demo", False)
    calls = []

    class Ticker:
        def __init__(self, *a, **kw):
            pass

        def history(self, **kw):
            calls.append(kw)
            return raw.copy()

    monkeypatch.setattr(yf, "Ticker", Ticker)
    p = Provider()
    first = p.history("AAPL", full=True)
    second = p.history("AAPL", full=True)
    assert len(calls) == 1 and calls[0]["auto_adjust"] is True
    assert first.equals(second) and calls[0]["timeout"] == settings.provider_timeout

    class Broken(Ticker):
        def history(self, **kw):
            raise ValueError("provider internal secret")

    monkeypatch.setattr(yf, "Ticker", Broken)
    p.cache.clear()
    with pytest.raises(MarketUnavailable, match="unavailable"):
        p.history("AAPL")


def test_finbert_batch_mapping_and_invalid_probabilities(monkeypatch):
    def classifier(texts, **kw):
        assert kw["max_length"] == 512 and kw["batch_size"] == 8 and kw["top_k"] is None
        return [
            [
                {"label": "negative", "score": 0.1},
                {"label": "positive", "score": 0.8},
                {"label": "neutral", "score": 0.1},
            ]
            for _ in texts
        ]

    monkeypatch.setattr(news, "ensure_finbert", lambda: classifier)
    scores = news.score_batch(["example", ""])
    assert scores[0]["label"] == "positive" and scores[1]["status"] == "unavailable"
    monkeypatch.setattr(
        news,
        "ensure_finbert",
        lambda: lambda *a, **kw: [[{"label": "bogus", "score": 1}]],
    )
    assert news.score_batch(["example"])[0]["status"] == "unavailable"


def test_local_only_finbert_initialization(monkeypatch):
    import sys

    seen = []

    def model_load(*a, **kw):
        seen.append(kw)
        return SimpleNamespace(
            config=SimpleNamespace(
                id2label={0: "positive", 1: "negative", 2: "neutral"}
            )
        )

    def token_load(*a, **kw):
        seen.append(kw)
        return "tokenizer"

    fake = SimpleNamespace(
        AutoModelForSequenceClassification=SimpleNamespace(from_pretrained=model_load),
        AutoTokenizer=SimpleNamespace(from_pretrained=token_load),
        pipeline=lambda *a, **kw: "loaded",
    )
    monkeypatch.setitem(sys.modules, "transformers", fake)
    monkeypatch.setattr(news, "_pipeline", None)
    assert news.ensure_finbert() == "loaded"
    assert all(
        k["local_files_only"] and k["revision"] == settings.finbert_revision
        for k in seen
    )


def mock_async_client(monkeypatch, lines):
    original = httpx.AsyncClient

    def respond(request):
        return httpx.Response(200, text=lines)

    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda *a, **kw: original(*a, **kw, transport=httpx.MockTransport(respond)),
    )


@pytest.mark.parametrize(
    "provider,lines",
    [
        (
            "ollama",
            '{"message":{"content":"first"}}\n{"message":{"content":"second"},"done":true}\n',
        ),
        (
            "groq",
            'data: {"choices":[{"delta":{"content":"first"}}]}\n\ndata: {"choices":[{"delta":{"content":"second"}}]}\n\ndata: [DONE]\n\n',
        ),
    ],
)
def test_real_adapter_stream_contracts(monkeypatch, provider, lines):
    monkeypatch.setenv("GROQ_API_KEY", "not-a-real-key")
    mock_async_client(monkeypatch, lines)

    async def collect():
        return [x async for x in chat.deltas(provider, [], [], "x")]

    assert asyncio.run(collect()) == ["first", "second"]


def test_malformed_adapter_is_error(monkeypatch):
    mock_async_client(monkeypatch, "not json\n")

    async def collect():
        return [x async for x in chat.deltas("ollama", [], [], "x")]

    with pytest.raises(json.JSONDecodeError):
        asyncio.run(collect())


def test_status_probe_and_history_budget(monkeypatch):
    monkeypatch.setattr(settings, "demo", False)
    mock_async_client(
        monkeypatch, json.dumps({"models": [{"name": settings.ollama_model}]})
    )
    chat.status_cache.clear()
    status = asyncio.run(chat.status())
    assert status["ollama"] and not status["cloud_fallback"]
    assert asyncio.run(chat.status()) == status
    history = [SimpleNamespace(role="user", content="x" * 4000) for _ in range(10)]
    messages = chat.messages_for([], history, "question")
    assert sum(len(m["content"]) for m in messages[1:-1]) <= 8000


def test_sentiment_live_provider_normalization(monkeypatch):
    monkeypatch.setattr(settings, "demo", False)
    monkeypatch.setenv("NEWS_API_KEY", "not-a-real-key")
    original = httpx.Client
    response = {
        "articles": [
            {
                "title": "Apple reports a company update",
                "description": "Update",
                "url": "https://example.com/a",
                "publishedAt": "2026-01-02T00:00:00Z",
                "source": {"name": "test fixture"},
            }
        ]
    }
    monkeypatch.setattr(
        httpx,
        "Client",
        lambda *a, **kw: original(
            *a,
            **kw,
            transport=httpx.MockTransport(lambda r: httpx.Response(200, json=response)),
        ),
    )
    monkeypatch.setattr(
        news,
        "score_batch",
        lambda texts: [
            {"status": "unavailable", "reason": "test failure"} for _ in texts
        ],
    )
    result = news.fetch_articles("AAPL", 10)
    assert result[0]["id"] and result[0]["sentiment"]["status"] == "unavailable"
    monkeypatch.delenv("NEWS_API_KEY")
    assert news.fetch_articles("AAPL", 10) == []


def test_remaining_journal_read_workflows(client):
    row = client.post(
        "/api/journal/trades",
        json={
            "ticker": "AAPL",
            "action": "BUY",
            "quantity": "2",
            "price_per_share": "100",
            "date": "2026-01-02",
            "fees": "1",
        },
    ).json()["trade"]
    assert row["cash_flow"] == -201
    portfolio = client.get("/api/journal/portfolio").json()
    assert portfolio["summary"]["valuation_complete"]
    assert portfolio["positions"][0]["total_invested"] == 201
    assert client.get("/api/journal/stats").json()["total_trades"] == 1
    assert (
        client.get("/api/journal/trades?ticker=AAPL&action=BUY&limit=1").json()["total"]
        == 1
    )
    assert (
        client.put(
            f"/api/journal/trades/{row['id']}", json={"notes": "updated"}
        ).json()["notes"]
        == "updated"
    )
    assert client.post("/api/journal/watchlist/AAPL").status_code == 200
    assert client.get("/api/journal/watchlist/prices").json()[0]["price"] > 0
    assert (
        client.delete(
            "/api/journal/watchlist/all", headers={"X-Confirm-Delete": "all watchlist"}
        ).status_code
        == 200
    )
    assert client.get("/api/sentiment/news/AAPL").status_code == 200
    assert client.get("/api/stocks/info/AAPL").status_code == 200
    assert client.get("/api/predict/models").json() == []
    assert (
        client.get("/api/predict/train/status/AAPL").json()["status"] == "not_started"
    )


def test_rate_and_concurrency_limits(client, monkeypatch):
    monkeypatch.setattr(
        "routes.prediction.predict", lambda _: {"status": "test fixture"}
    )
    for _ in range(60):
        assert client.get("/api/predict/").status_code == 200
    assert client.get("/api/predict/AAPL").status_code == 429
    assert client.get("/health/live").status_code == 200


def test_training_child_timeout_and_failure_recovery(tmp_path, monkeypatch):
    import subprocess

    from services.jobs import TrainingJobs, train_child

    seen = []

    class Process:
        returncode = None

        def poll(self):
            return self.returncode

        def terminate(self):
            self.returncode = -15

        def wait(self, **kwargs):
            return self.returncode

    def command(cmd, **kwargs):
        seen.append(cmd)
        return Process()

    clock = iter([0, 301])
    monkeypatch.setattr("services.jobs.time.monotonic", lambda: next(clock))
    monkeypatch.setattr(subprocess, "Popen", command)
    manager = TrainingJobs(1, 1)
    manager.submit("AAPL", train_child)
    manager.close()
    assert next(iter(manager.jobs.values()))["status"] == "failed"
    assert "--synthetic" in seen[0]
    monkeypatch.setattr(settings, "demo", False)
    with pytest.raises(ValueError):
        train_child({"id": "missing", "ticker": "AAPL"})


def test_queue_history_memory_bound(tmp_path):
    from services.jobs import TrainingJobs

    manager = TrainingJobs(1, 1)
    for i in range(128):
        manager.jobs[str(i)] = {"status": "succeeded"}
    manager.submit("AAPL", lambda _: None)
    manager.close()
    assert len(manager.jobs) == 128


def test_cancel_queued_and_running_jobs(tmp_path):
    import threading

    from services.jobs import TrainingJobs

    release = threading.Event()
    started = threading.Event()
    manager = TrainingJobs(1, 2)

    def work(job):
        started.set()
        release.wait(2)

    one = manager.submit("AAPL", work)
    started.wait(1)
    two = manager.submit("MSFT", lambda _: None)
    manager.cancel(one["id"])
    manager.cancel(two["id"])
    release.set()
    manager.close()
    assert manager.jobs[one["id"]]["status"] == "cancelled"
    assert manager.jobs[two["id"]]["status"] == "cancelled"


def test_nonfinite_optional_fundamentals_and_unsupported_exchange(monkeypatch):
    monkeypatch.setattr(
        market,
        "profile",
        lambda _: {"marketCap": float("nan"), "trailingPE": float("inf")},
    )
    q = market.quote("AAPL")
    assert q["market_cap"] is None and q["pe_ratio"] is None
    with pytest.raises(ValueError):
        market.history("SHOP.TO")


def test_aggregate_telemetry_excludes_financial_records(client):
    client.post(
        "/api/journal/trades",
        json={
            "ticker": "AAPL",
            "action": "BUY",
            "quantity": "2",
            "price_per_share": "100",
            "date": "2026-01-02",
            "notes": "private-fixture-note",
        },
    )
    client.get("/api/stocks/quote/AAPL")
    data = client.get("/api/metrics").json()
    assert data["market_provider"]["fetches"] > 0
    assert data["active_model_count"] == 0
    assert "private-fixture-note" not in json.dumps(data)
    assert "AAPL" not in json.dumps(data)
