import asyncio
import os
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter

router = APIRouter()

_START_MONO = time.monotonic()
_BACKEND_ROOT = Path(__file__).resolve().parent.parent
_DATA_DIR = _BACKEND_ROOT / "data"
_DB_PATH = _DATA_DIR / "journal.db"


def _count_ml_models() -> int:
    if not _DATA_DIR.is_dir():
        return 0
    return len([p for p in _DATA_DIR.iterdir() if p.suffix.lower() == ".pkl"])


def _database_ok() -> bool:
    try:
        _DATA_DIR.mkdir(parents=True, exist_ok=True)
        if _DB_PATH.exists():
            conn = sqlite3.connect(f"file:{_DB_PATH}?mode=ro", uri=True)
            try:
                conn.execute("SELECT 1")
            finally:
                conn.close()
            return True
        return True
    except Exception:
        return False


async def _yfinance_ok() -> bool:
    def _fetch() -> bool:
        try:
            import yfinance as yf

            t = yf.Ticker("AAPL")
            h = t.history(period="5d", interval="1d")
            return h is not None and len(h) >= 0
        except Exception:
            return False

    try:
        return await asyncio.wait_for(asyncio.to_thread(_fetch), timeout=2.0)
    except (asyncio.TimeoutError, Exception):
        return False


@router.get("/health")
async def health():
    yf_ok = await _yfinance_ok()
    news_ok = bool((os.getenv("NEWS_API_KEY") or "").strip())
    groq_ok = bool((os.getenv("GROQ_API_KEY") or "").strip())
    db_ok = _database_ok()
    model_count = _count_ml_models()
    uptime = int(time.monotonic() - _START_MONO)
    ts = datetime.now(timezone.utc).isoformat()

    return {
        "status": "ok",
        "version": "1.0.0",
        "services": {
            "yfinance": yf_ok,
            "newsapi": news_ok,
            "groq": groq_ok,
            "database": db_ok,
            "ml_models": model_count,
        },
        "uptime_seconds": uptime,
        "timestamp": ts,
    }
