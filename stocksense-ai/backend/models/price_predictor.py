"""Safe inference; explicit CLI training; shared feature transform."""

from datetime import datetime, timedelta, timezone

import numpy as np
from config import settings
from services.market import market, next_session
from services.symbols import canonical_symbol

from models.evaluation import aligned_proba, temperature
from models.features import FEATURES, engineer_features, generate_labels
from models.registry import load


def predict(ticker: str) -> dict:
    symbol = canonical_symbol(ticker)
    raw = market.history(symbol, full=True)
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
        model, metadata = load(symbol)
        if metadata["simulated"]:
            raise ValueError("Synthetic model cannot be used in live mode")
        probs = temperature(
            aligned_proba(model, features.loc[[origin], FEATURES]),
            metadata["temperature"],
        )[0]
        version = metadata["version"]
    now = datetime.now(timezone.utc)
    return {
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
        "threshold": 0.005,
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
    }
