import time
from datetime import datetime, timezone

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from persistence.database import get_db
from runtime import settings

router = APIRouter()
START = time.monotonic()


@router.get("/health/live")
def live():
    return {
        "status": "ok",
        "version": "0.2.0",
        "simulated": settings.demo,
        "uptime_seconds": int(time.monotonic() - START),
    }


@router.get("/health/ready")
def ready():
    try:
        conn = get_db()
        try:
            ok = (
                conn.execute("PRAGMA quick_check").fetchone()[0] == "ok"
                and conn.execute("PRAGMA user_version").fetchone()[0] == 1
            )
        finally:
            conn.close()
    except Exception:
        ok = False
    return JSONResponse(
        {
            "status": "ok" if ok else "not_ready",
            "services": {"database": ok},
            "simulated": settings.demo,
        },
        status_code=200 if ok else 503,
    )


@router.get("/health")
def health():
    return {
        **live(),
        "services": {
            "database": ready().status_code == 200,
            "yfinance": "synthetic" if settings.demo else "not probed",
            "newsapi": "optional; not probed",
            "groq": "optional; not probed",
            "ml_models": len(
                list((settings.data_dir / "registry").glob("*/current.json"))
            ),
        },
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
