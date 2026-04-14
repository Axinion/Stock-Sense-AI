import asyncio
import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse

router = APIRouter()

_DATA_DIR = Path(__file__).resolve().parent.parent / "data"
_CACHE_TTL_SEC = 3600
_VALID_PERIODS = frozenset({"2y", "3y", "5y"})

_prediction_cache: dict[str, tuple[float, dict]] = {}
_training_status: dict[str, str] = {}
_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="predict_train")


def _cache_key(ticker: str) -> str:
    return ticker.strip().upper()


def _load_metadata(sym: str) -> dict | None:
    path = _DATA_DIR / f"metadata_{sym}.json"
    if not path.exists():
        return None
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return None


def _train_job(sym: str, period: str) -> None:
    from models.price_predictor import train_model

    try:
        train_model(sym, period=period)
        _training_status[sym] = "complete"
        ck = _cache_key(sym)
        _prediction_cache.pop(ck, None)
    except Exception as exc:
        print(f"Training failed for {sym}: {exc}")
        _training_status[sym] = "failed"


@router.get("/")
def root():
    return {"module": "prediction", "status": "ready"}


@router.get("/models")
def list_models():
    out = []
    if not _DATA_DIR.exists():
        return out
    for p in sorted(_DATA_DIR.glob("metadata_*.json")):
        stem = p.stem
        if not stem.startswith("metadata_"):
            continue
        sym = stem.replace("metadata_", "", 1).upper()
        try:
            with open(p, encoding="utf-8") as f:
                meta = json.load(f)
        except (OSError, json.JSONDecodeError):
            continue
        n_train = int(meta.get("train_samples") or 0)
        n_test = int(meta.get("test_samples") or 0)
        out.append(
            {
                "ticker": sym,
                "accuracy": meta.get("accuracy"),
                "trained_at": meta.get("trained_at"),
                "samples": n_train + n_test,
            }
        )
    return out


@router.get("/train/status/{ticker}")
def get_train_status(ticker: str):
    sym = ticker.strip().upper()
    status = _training_status.get(sym, "not_started")
    if status == "not_started" and (_DATA_DIR / f"model_{sym}.pkl").exists():
        status = "complete"
    body: dict = {"ticker": sym, "status": status}
    if status == "complete":
        meta = _load_metadata(sym)
        if meta is not None:
            body["metadata"] = meta
    return body


@router.post("/train/{ticker}")
async def post_train(
    ticker: str,
    period: str = Query("5y", description="Training history window"),
):
    sym = ticker.strip().upper()
    if period not in _VALID_PERIODS:
        raise HTTPException(
            status_code=400,
            detail={"error": "Invalid period", "allowed": sorted(_VALID_PERIODS)},
        )
    _training_status[sym] = "training"
    loop = asyncio.get_event_loop()
    loop.run_in_executor(_executor, _train_job, sym, period)
    return {
        "status": "training_started",
        "ticker": sym,
        "message": (
            "Model training in background. "
            f"Check GET /api/predict/{sym} in ~30 seconds."
        ),
    }


@router.get("/{ticker}")
def get_prediction(ticker: str):
    from models.price_predictor import predict as predict_price

    sym = ticker.strip().upper()
    now = time.time()
    ck = _cache_key(sym)
    hit = _prediction_cache.get(ck)
    if hit is not None:
        exp, payload = hit
        if now < exp:
            out = {**payload, "cache_note": "Prediction valid until market close"}
            print(f"Prediction request for {sym}: {out.get('prediction')} (cached)")
            return out

    try:
        result = predict_price(sym)
    except FileNotFoundError:
        return JSONResponse(
            status_code=404,
            content={
                "error": (
                    f"Model not trained for {sym}. "
                    f"Use POST /api/predict/train/{sym} first."
                ),
                "trained": False,
            },
        )
    except Exception as exc:
        print(f"Prediction error for {sym}: {exc}")
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    result = {**result, "cache_note": "Prediction valid until market close"}
    _prediction_cache[ck] = (now + _CACHE_TTL_SEC, dict(result))
    print(f"Prediction request for {sym}: {result.get('prediction')}")
    return result
