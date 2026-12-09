"""Measured offline workload in an isolated temporary journal. No provider/network calls."""

import argparse
import asyncio
import json
import platform
import resource
import socket
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "stocksense-ai/backend"))
import bootstrap  # noqa: F401
import numpy as np
from config import settings
from fastapi.testclient import TestClient
from main import create_app
from models.evaluation import evaluate
from models.price_predictor import _prediction_cache
from models.registry import _LOADED, load, save
from services.chat import deltas
from services.market import synthetic


def distribution(values):
    return {
        "samples": len(values),
        "p50_ms": float(np.quantile(values, 0.5) * 1000),
        "p95_ms": float(np.quantile(values, 0.95) * 1000),
    }


def main(args):
    if args.output.exists():
        raise ValueError("Choose a new output path")

    def forbidden(*a, **kw):
        raise AssertionError("Network forbidden in offline benchmark")

    socket.socket.connect = forbidden
    settings.demo = True
    settings.public = False
    settings.log_level = "WARNING"
    results = {}
    with tempfile.TemporaryDirectory(prefix="stocksense-benchmark-") as temporary:
        settings.data_dir = Path(temporary)
        started = time.perf_counter()
        app = create_app()
        with TestClient(app) as client:
            cold = time.perf_counter() - started
            startup = None
            routes = [
                "/api/stocks/quote/AAPL",
                "/api/stocks/history/AAPL",
                "/api/stocks/indicators/AAPL",
                "/api/sentiment/aggregate/AAPL",
                "/api/predict/AAPL",
                "/api/journal/portfolio",
                "/api/journal/trades",
            ]
            for route in routes:
                for _ in range(3):
                    assert client.get(route).status_code == 200

                def sample(_):
                    start = time.perf_counter()
                    response = client.get(route)
                    return time.perf_counter() - start, response.status_code

                with ThreadPoolExecutor(4) as pool:
                    measured = list(pool.map(sample, range(args.iterations)))
                results[route] = {
                    **distribution([m[0] for m in measured]),
                    "unexpected_errors": sum(m[1] != 200 for m in measured),
                    "concurrency": 4,
                    "warmup": 3,
                }
            writes = []
            for _ in range(10):
                started = time.perf_counter()
                response = client.post(
                    "/api/journal/trades",
                    json={
                        "ticker": "AAPL",
                        "action": "BUY",
                        "date": "2026-01-02",
                        "quantity": "1",
                        "price_per_share": "100",
                    },
                )
                assert response.status_code == 200
                tid = response.json()["trade"]["id"]
                assert client.delete(f"/api/journal/trades/{tid}").status_code == 200
                writes.append(time.perf_counter() - started)
            results["journal_create_delete_transaction_pair"] = {
                **distribution(writes),
                "concurrency": 1,
            }
            uncached = []
            for _ in range(10):
                _prediction_cache.clear()
                started = time.perf_counter()
                response = client.get("/api/predict/AAPL")
                assert response.status_code == 200
                uncached.append(time.perf_counter() - started)
            results["demo_prediction_uncached"] = {
                **distribution(uncached),
                "concurrency": 1,
            }
            started = time.perf_counter()
            report, model = evaluate(
                synthetic("AAPL"), "AAPL", source="synthetic-v1", simulated=True
            )
            training = time.perf_counter() - started
            meta = save("AAPL", model, report)
            artifact = []
            for _ in range(10):
                _LOADED.clear()
                started = time.perf_counter()
                load("AAPL", meta["version"])
                artifact.append(time.perf_counter() - started)
            results["artifact_cold_load"] = {**distribution(artifact), "concurrency": 1}
            latencies = []
            for _ in range(5):
                started = time.perf_counter()
                response = client.post(
                    "/api/chat/message",
                    json={"ticker": "AAPL", "message": "price summary"},
                )
                assert response.status_code == 200
                latencies.append(time.perf_counter() - started)
            results["demo_chat_total"] = {**distribution(latencies), "concurrency": 1}

            async def first_token():
                values = []
                for _ in range(5):
                    start = time.perf_counter()
                    generator = deltas("demo", [], [], "unsupported")
                    await anext(generator)
                    values.append(time.perf_counter() - start)
                    await generator.aclose()
                return values

            results["demo_provider_first_token"] = {
                **distribution(asyncio.run(first_token())),
                "note": "direct async generator; HTTP buffering excluded",
            }
            telemetry = client.get("/api/metrics").json()
    output = {
        "kind": "synthetic offline post-change measurements; no before/after improvement claim",
        "hardware": platform.platform(),
        "python": sys.version,
        "cpu": platform.processor(),
        "logical_cpus": __import__("os").cpu_count(),
        "cold_app_lifespan_seconds": cold,
        "import_and_app_start_seconds": startup,
        "training_and_evaluation_seconds": training,
        "peak_rss_native": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
        "rss_unit": "bytes" if sys.platform == "darwin" else "KiB",
        "results": results,
        "telemetry": telemetry,
        "limitations": [
            "Not an SLA",
            "TestClient in-process; excludes real socket/proxy latency",
            "Synthetic sentiment/chat; real FinBERT benchmark separate",
            "Reference fresh-install time not measured",
        ],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(output, indent=2, allow_nan=False) + "\n")
    print(json.dumps({k: v.get("p95_ms") for k, v in results.items()}))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--iterations", type=int, default=20)
    a = p.parse_args()
    if not 5 <= a.iterations <= 20:
        p.error("Use 5–20 iterations within local rate budget")
    main(a)
