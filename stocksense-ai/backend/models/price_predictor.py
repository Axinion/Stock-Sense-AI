"""Safe inference; explicit CLI training; shared feature transform."""

import hashlib
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd
from runtime import settings
from services.cache import TTLCache
from services.forecast_log import record
from services.market import CALENDAR, market, next_session
from services.symbols import canonical_symbol

from models.evaluation import aligned_proba, temperature
from models.features import FEATURES, engineer_features, generate_labels
from models.readiness import readiness
from models.registry import load

_prediction_cache = TTLCache(settings.cache_size, settings.cache_ttl)


def predict(ticker: str) -> dict:
    symbol = canonical_symbol(ticker)
    model, metadata = (None, None) if settings.demo else load(symbol)
    raw = market.history(symbol, full=True)
    if metadata is not None:
        manifest = metadata["report"]["data_manifest"]
        if str(raw.index[0].date()) != manifest["start"][:10]:
            raise ValueError(
                "Training/inference history origins differ; recursive indicator initialization is incompatible"
            )
        if metadata["report"].get("horizon_sessions", 1) != 1:
            raise ValueError("Unsupported model forecast horizon")
    version = "synthetic-prior-v1" if settings.demo else metadata["version"]
    fingerprint = hashlib.sha256(
        raw.to_numpy().tobytes() + raw.index.asi8.tobytes()
    ).hexdigest()
    cache_key = f"{symbol}:{version}:{fingerprint}:{settings.demo}"
    cached = _prediction_cache.get(cache_key)
    if cached is not None and not (
        not settings.demo
        and cached.get("decision") == "issued"
        and pd.Timestamp.now(tz="UTC")
        >= CALENDAR.session_open(cached["target_session"])
    ):
        return {**cached, "prediction_cache_hit": True}
    features = engineer_features(raw)
    origin = raw.index[-1]
    if origin not in features.index or features.loc[origin].isna().any():
        raise ValueError(
            "Latest completed bar has missing features; refusing stale last-valid row"
        )
    if settings.demo:
        # No fake trained model or accuracy: explicit class-prior demonstration baseline.
        labels = generate_labels(raw).dropna().astype(int) + 1
        probs = np.bincount(labels, minlength=3) / len(labels)
        version, metadata = "synthetic-prior-v1", None
    else:
        if metadata["simulated"]:
            raise ValueError("Synthetic model cannot be used in live mode")
        probs = temperature(
            aligned_proba(model, features.loc[[origin], FEATURES]),
            metadata["temperature"],
        )[0]
        version = metadata["version"]
    now = datetime.now(timezone.utc)
    payload = {
        "ticker": symbol,
        "prediction": ["DOWN", "SIDEWAYS", "UP"][int(np.argmax(probs))],
        "confidence": float(max(probs)),
        "confidence_kind": "maximum probability, not certainty",
        "probabilities": dict(zip(["down", "sideways", "up"], map(float, probs))),
        "predicted_at": now.isoformat(),
        "forecast_origin": origin.date().isoformat(),
        "as_of": origin.date().isoformat(),
        "target_session": next_session(origin).date().isoformat(),
        "horizon_sessions": 1,
        "threshold": metadata["report"].get("threshold", 0.005) if metadata else 0.005,
        "model_version": version,
        "status": "simulated baseline" if settings.demo else "experimental",
        "calibration": "not calibrated"
        if settings.demo
        else "temperature fitted on development calibration subset",
        "model_accuracy": metadata["report"]["holdout"]["metrics"][
            "xgboost_calibrated"
        ]["accuracy"]
        if metadata
        else None,
        "baseline_accuracy": metadata["report"]["holdout"]["metrics"]["majority"][
            "accuracy"
        ]
        if metadata
        else None,
        "evaluation_interval": [
            metadata["report"]["holdout"][k] for k in ["start", "end"]
        ]
        if metadata
        else None,
        "model_trained_at": metadata["trained_at"] if metadata else None,
        "features_used": len(FEATURES),
        "expires_at": (now + timedelta(seconds=settings.cache_ttl)).isoformat(),
        "cache_note": "Expires at expires_at; refreshed from completed bars only",
        **raw.attrs,
        "prediction_cache_hit": False,
    }
    reasons = []
    if not settings.demo:
        gate = readiness(metadata)
        if not gate["eligible"]:
            reasons.append("Model does not pass current research-readiness checks.")
        if payload.get("stale"):
            reasons.append("Source data is stale; target may already have started.")
        if pd.Timestamp(now) >= CALENDAR.session_open(payload["target_session"]):
            reasons.append("Target session has already opened.")
        ordered = sorted(probs, reverse=True)
        if ordered[0] < 0.60 or ordered[0] - ordered[1] < 0.10:
            reasons.append(
                "Class probabilities are too weak or too similar (minimum 0.60 and 0.10 margin)."
            )
    payload.update(
        decision="abstained" if reasons else "issued",
        abstention_reasons=reasons,
        abstention_policy="research-abstention-v1",
        candidate_direction=payload["prediction"],
    )
    if reasons:
        payload["prediction"] = "INSUFFICIENT_EVIDENCE"
    payload["tracking"] = record(payload)
    _prediction_cache.set(cache_key, payload)
    return payload
