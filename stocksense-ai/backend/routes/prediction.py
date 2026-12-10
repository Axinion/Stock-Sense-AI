from config import settings as operator_settings
from fastapi import APIRouter, HTTPException, Request
from models.price_predictor import predict
from models.registry import load
from pydantic import BaseModel
from runtime import settings
from schemas import Prediction
from services import forecast_log, model_management
from services.jobs import QueueFull, train_child
from services.market import market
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


def private_market():
    if settings.public or settings.demo:
        raise HTTPException(403, "Model management requires private market mode")


class TrainingControl(BaseModel):
    enabled: bool


@router.get("/management/{ticker}")
def model_status(ticker: Symbol):
    if settings.public:
        raise HTTPException(403, "Model artifacts are private")
    return model_management.catalog(ticker)


@router.post("/management/training")
def training_control(control: TrainingControl):
    private_market()
    if settings.data_dir != operator_settings.data_dir:
        raise HTTPException(
            403, "Start the server in market mode to enable local training"
        )
    operator_settings.training_enabled = control.enabled
    return {
        "training_enabled": control.enabled,
        "note": "Local session setting; resets on server restart. Activation remains separate.",
    }


@router.post("/management/{ticker}/activate/{version}")
def activate_model(ticker: Symbol, version: str):
    private_market()
    try:
        result = model_management.activate(ticker, version)
    except (OSError, ValueError, KeyError):
        raise HTTPException(409, "Model artifact is missing or incompatible") from None
    if not result["activated"]:
        raise HTTPException(
            409, "Activation blocked: " + " ".join(result["readiness"]["reasons"])
        )
    return result


@router.post("/management/{ticker}/deactivate")
def deactivate_model(ticker: Symbol):
    private_market()
    from models.registry import deactivate

    deactivate(ticker)
    return {"active_version": None}


@router.get("/management/{ticker}/forecasts")
def forecasts(ticker: Symbol):
    private_market()
    return forecast_log.list_forecasts(ticker)


@router.post("/management/{ticker}/forecasts/score")
def score_forecasts(ticker: Symbol):
    private_market()
    return forecast_log.score(ticker, market.history(ticker, full=True))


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
        private_market()
        if settings.data_dir != operator_settings.data_dir:
            raise HTTPException(403, "Training requires the server startup market mode")
        jobs = request.app.state.jobs
        with jobs.lock:
            if ticker in jobs.active:
                return dict(jobs.jobs[jobs.active[ticker]])
            if len(jobs.active) >= jobs.capacity:
                raise QueueFull("Training queue full")
            try:
                snapshot = model_management.prepare_snapshot(ticker)
            except ValueError:
                raise HTTPException(
                    409,
                    "Training requires a fresh, complete adjusted-price snapshot. Check source availability and retry after the latest session is complete.",
                ) from None
            return jobs.submit(ticker, train_child, snapshot_id=snapshot)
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
            f"{ticker} model not activated. Open Model Manager to inspect evaluation results or train a model.",
        ) from None
    except (KeyError, ValueError):
        raise HTTPException(
            409,
            "Missing features or incompatible/corrupt model; inspect local artifacts",
        ) from None
