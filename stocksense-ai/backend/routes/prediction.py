from fastapi import APIRouter, HTTPException, Request
from models.price_predictor import predict
from models.registry import load
from runtime import settings
from schemas import Prediction
from services.jobs import QueueFull, train_child
from services.symbols import Symbol

router = APIRouter()


@router.get("/")
def root():
    return {"module": "prediction", "status": "ready"}


@router.get("/models")
def list_models():
    out = []
    for path in (settings.data_dir / "registry").glob("*/current.json"):
        try:
            _, m = load(path.parent.name)
            out.append(
                {
                    "ticker": m["symbol"],
                    "trained_at": m["trained_at"],
                    "version": m["version"],
                    "status": m["status"],
                }
            )
        except (ValueError, KeyError, OSError):
            continue
    return out


@router.get("/train/status/{ticker}")
def get_train_status(ticker: Symbol, request: Request):
    jobs = request.app.state.jobs
    matches = [j for j in jobs.jobs.values() if j["ticker"] == ticker]
    return (
        dict(max(matches, key=lambda j: j["created_at"]))
        if matches
        else {"ticker": ticker, "status": "not_started"}
    )


@router.post("/train/{ticker}", status_code=202)
def post_train(ticker: Symbol, request: Request):
    if not settings.training_enabled or settings.public:
        raise HTTPException(403, "Training disabled; use the reproducible local CLI")
    try:
        return request.app.state.jobs.submit(ticker, train_child)
    except QueueFull:
        raise HTTPException(429, "Training queue full") from None


@router.post("/train/jobs/{job_id}/cancel", status_code=202)
def cancel_training(job_id: str, request: Request):
    if not settings.training_enabled or settings.public:
        raise HTTPException(403, "Training control disabled")
    try:
        return request.app.state.jobs.cancel(job_id)
    except KeyError:
        raise HTTPException(404, "Training job not found") from None


@router.get("/{ticker}", response_model=Prediction)
def get_prediction(ticker: Symbol):
    try:
        return predict(ticker)
    except FileNotFoundError:
        raise HTTPException(
            404,
            "No compatible promoted model; train and promote explicitly with the local CLI",
        ) from None
    except (KeyError, ValueError):
        raise HTTPException(
            409,
            "Missing features or incompatible/corrupt model; inspect local artifacts",
        ) from None
