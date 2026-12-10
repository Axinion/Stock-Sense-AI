import asyncio
import json
import logging
import time
import uuid
from collections import Counter
from contextlib import asynccontextmanager

import bootstrap  # noqa: F401
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from persistence.database import init_db
from routes import (
    ai_chat,
    health,
    journal,
    opportunities,
    prediction,
    sentiment,
    stocks,
)
from runtime import mode_settings, operator_settings, request_settings, settings
from services.jobs import TrainingJobs
from services.market import MarketUnavailable, market
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("stocksense")


def error(request, status, code, message):
    return JSONResponse(
        {
            "code": code,
            "message": message,
            "error": message,
            "request_id": getattr(request.state, "request_id", None),
        },
        status_code=status,
    )


def create_app():
    @asynccontextmanager
    async def lifespan(app):
        logging.basicConfig(level=settings.log_level, format="%(message)s")
        logging.getLogger("httpx").setLevel(logging.WARNING)
        init_db()
        app.state.jobs = TrainingJobs(
            settings.training_workers, settings.training_queue
        )
        app.state.chat_slots = asyncio.Semaphore(settings.chat_concurrency)
        app.state.metrics = Counter()
        app.state.rate = {}
        app.state.mode_directories = {settings.data_dir}
        app.state.mode_lock = asyncio.Lock()
        yield
        await asyncio.to_thread(app.state.jobs.close)
        market.close()

    app = FastAPI(title="StockSense AI", version="0.2.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Content-Type", "X-Confirm-Delete", "X-StockSense-Mode"],
    )
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts)

    @app.middleware("http")
    async def boundary(request: Request, call_next):
        request.state.request_id = uuid.uuid4().hex
        started = time.perf_counter()
        if settings.public and (
            request.url.path.startswith("/api/journal")
            or request.url.path.startswith("/api/predict/train")
        ):
            return error(
                request,
                403,
                "FORBIDDEN",
                "Private journal and training disabled in public demo",
            )
        origin = request.headers.get("origin")
        if origin and origin not in settings.allowed_origins:
            return error(request, 403, "ORIGIN_DENIED", "Origin is not allowed")
        # Bound actual received body, including chunked transfer, before route parsing.
        size = 0
        chunks = []
        async for chunk in request.stream():
            size += len(chunk)
            if size > settings.max_body_bytes:
                return error(request, 413, "BODY_TOO_LARGE", "Request body too large")
            chunks.append(chunk)
        request._body = b"".join(chunks)
        expensive = request.url.path.startswith(
            ("/api/chat/", "/api/predict/")
        ) and not request.url.path.endswith("/status")
        if expensive:
            # Local single-owner/public demo coarse global budget, fixed cardinality.
            bucket = int(time.monotonic() // 60)
            if app.state.rate.get("bucket") != bucket:
                app.state.rate.update(bucket=bucket, count=0)
            app.state.rate["count"] += 1
            if app.state.rate["count"] > 60:
                return error(
                    request,
                    429,
                    "RATE_LIMIT",
                    "Research/training request budget exceeded; retry next minute",
                )
        if request.url.path.startswith(
            ("/api/stocks/", "/api/sentiment/", "/api/opportunities")
        ):
            bucket = int(time.monotonic() // 60)
            if app.state.rate.get("market_bucket") != bucket:
                app.state.rate["market_bucket"], app.state.rate["market_count"] = (
                    bucket,
                    0,
                )
            app.state.rate["market_count"] += 1
            if app.state.rate["market_count"] > 120:
                return error(
                    request,
                    429,
                    "RATE_LIMIT",
                    "Market request budget exceeded; retry next minute",
                )
        try:
            response = await call_next(request)
        except Exception:
            logger.error(
                json.dumps(
                    {"event": "request_failed", "request_id": request.state.request_id}
                )
            )
            response = error(request, 500, "INTERNAL_ERROR", "Internal service error")
        response.headers["X-Request-ID"] = request.state.request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        app.state.metrics[f"status_{response.status_code // 100}xx"] += 1
        app.state.metrics["requests"] += 1
        logger.info(
            json.dumps(
                {
                    "event": "request",
                    "request_id": request.state.request_id,
                    "method": request.method,
                    "status": response.status_code,
                    "duration_ms": round((time.perf_counter() - started) * 1000, 3),
                }
            )
        )
        return response

    @app.middleware("http")
    async def runtime_mode(request: Request, call_next):
        mode = request.headers.get("x-stocksense-mode")
        if mode is not None and mode not in {"demo", "market"}:
            return error(request, 400, "INVALID_MODE", "Use demo or market mode")
        if (
            operator_settings.public
            and mode == "market"
            and request.url.path != "/api/config"
        ):
            return error(request, 403, "FORBIDDEN", "Public demo mode is locked")
        snapshot = mode_settings(
            operator_settings.demo
            if mode is None or operator_settings.public
            else mode == "demo"
        )
        token = request_settings.set(snapshot)
        try:
            async with app.state.mode_lock:
                if snapshot.data_dir not in app.state.mode_directories:
                    await asyncio.to_thread(init_db)
                    app.state.mode_directories.add(snapshot.data_dir)
            response = await call_next(request)
            response.headers["X-StockSense-Mode"] = (
                "demo" if snapshot.demo else "market"
            )
            return response
        finally:
            request_settings.reset(token)

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request, exc):
        return error(request, exc.status_code, "REQUEST_FAILED", str(exc.detail))

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        # Never echo submitted values (can contain secrets/journal text).
        return error(
            request,
            422,
            "VALIDATION_ERROR",
            "Invalid request fields: "
            + ", ".join(".".join(map(str, e["loc"])) for e in exc.errors()),
        )

    @app.exception_handler(MarketUnavailable)
    async def provider_error(request, exc):
        return error(
            request, 503, "MARKET_UNAVAILABLE", "Market data unavailable; retry later"
        )

    @app.exception_handler(ValueError)
    async def value_error(request, exc):
        return error(
            request, 400, "INVALID_INPUT", "Invalid data or unsupported period/interval"
        )

    @app.get("/api/config")
    def config():
        return {
            "demo": settings.demo,
            "public": settings.public,
            "mode_switch_allowed": not settings.public,
            "training_enabled": settings.training_enabled and not settings.public,
            "source": "synthetic-v1" if settings.demo else "delayed vendor snapshots",
            "calendar": "XNYS",
            "currency": "USD",
        }

    @app.get("/api/metrics")
    def metrics():
        from collections import Counter
        from datetime import datetime, timezone

        from models.price_predictor import _prediction_cache
        from services.chat import status_cache
        from services.market import market
        from services.news import stats as sentiment_stats

        ages = []
        for pointer in list((settings.data_dir / "registry").glob("*/current.json"))[
            :128
        ]:
            try:
                from models.registry import load

                _, metadata = load(pointer.parent.name)
                ages.append(
                    max(
                        0,
                        (
                            datetime.now(timezone.utc)
                            - datetime.fromisoformat(metadata["trained_at"])
                        ).total_seconds(),
                    )
                )
            except (OSError, ValueError, KeyError):
                continue
        with app.state.jobs.lock:
            job_states = dict(
                Counter(j["status"] for j in app.state.jobs.jobs.values())
            )
        return {
            "requests": dict(app.state.metrics),
            "market_cache": {"hits": market.cache.hits, "misses": market.cache.misses},
            "training_active": len(app.state.jobs.active),
            "training_states": job_states,
            "market_provider": dict(market.stats),
            "sentiment": dict(sentiment_stats),
            "prediction_cache": {
                "hits": _prediction_cache.hits,
                "misses": _prediction_cache.misses,
            },
            "provider_status_cached": status_cache.get(f"status:{settings.demo}"),
            "active_model_count": len(ages),
            "oldest_active_model_age_seconds": max(ages) if ages else None,
            "telemetry": "local aggregate only; no prompts or financial records",
        }

    for module, prefix in [
        (stocks, "stocks"),
        (opportunities, "opportunities"),
        (sentiment, "sentiment"),
        (prediction, "predict"),
        (journal, "journal"),
        (ai_chat, "chat"),
    ]:
        app.include_router(module.router, prefix=f"/api/{prefix}", tags=[prefix])
    app.include_router(health.router)
    return app


app = create_app()
