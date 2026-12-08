"""Frozen chronological evaluation. Synthetic runs test software, never market skill."""

from __future__ import annotations

import hashlib
import importlib.metadata
import json
import platform
import subprocess
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import minimize_scalar
from services.market import normalize, sessions
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    log_loss,
)
from sklearn.model_selection import TimeSeriesSplit
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from models.features import FEATURES, GROUPS, VERSION, dataset, generate_labels

NAMES = ["DOWN", "SIDEWAYS", "UP"]
SEED = 42


def aligned_proba(model, x):
    p = np.zeros((len(x), 3))
    for i, cls in enumerate(model.classes_):
        p[:, int(cls)] = model.predict_proba(x)[:, i]
    return p / p.sum(axis=1, keepdims=True)


def temperature(p, value=1.0):
    logits = np.log(np.clip(p, 1e-12, 1)) / value
    logits -= logits.max(axis=1, keepdims=True)
    scores = np.exp(logits)
    return scores / scores.sum(axis=1, keepdims=True)


def metrics(y, p, *, bootstrap=True):
    y = np.asarray(y, dtype=int)
    pred = p.argmax(axis=1)
    conf = p.max(axis=1)
    bins = []
    for lo in np.linspace(0, 0.9, 10):
        m = (conf >= lo) & (conf < lo + 0.1 + (1e-9 if lo > 0.89 else 0))
        bins.append(
            {
                "lower": float(lo),
                "count": int(m.sum()),
                "confidence": float(conf[m].mean()) if m.any() else None,
                "accuracy": float((pred[m] == y[m]).mean()) if m.any() else None,
            }
        )
    result = {
        "samples": len(y),
        "class_support": np.bincount(y, minlength=3).tolist(),
        "accuracy": float(accuracy_score(y, pred)),
        "balanced_accuracy": float(balanced_accuracy_score(y, pred)),
        "macro_f1": float(
            f1_score(y, pred, labels=[0, 1, 2], average="macro", zero_division=0)
        ),
        "log_loss": float(log_loss(y, p, labels=[0, 1, 2])),
        "brier_multiclass_sum": float(np.mean(np.sum((p - np.eye(3)[y]) ** 2, axis=1))),
        "confusion_matrix": confusion_matrix(y, pred, labels=[0, 1, 2]).tolist(),
        "per_class": classification_report(
            y,
            pred,
            labels=[0, 1, 2],
            target_names=NAMES,
            output_dict=True,
            zero_division=0,
        ),
        "confidence_coverage_ge_0_6": float((conf >= 0.6).mean()),
        "reliability": bins,
    }
    if bootstrap:
        rng = np.random.default_rng(SEED)
        # 20-session moving blocks (~one trading month), no IID row independence claim.
        n, block = len(y), min(20, len(y))
        stats = []
        for _ in range(200):
            starts = rng.integers(0, n - block + 1, int(np.ceil(n / block)))
            ix = np.concatenate([np.arange(s, s + block) for s in starts])[:n]
            stats.append(np.mean(pred[ix] == y[ix]))
        result["accuracy_block_bootstrap_95"] = np.quantile(
            stats, [0.025, 0.975]
        ).tolist()
        result["bootstrap"] = {
            "replicates": 200,
            "block_sessions": block,
            "interpretation": "descriptive interval; no cross-ticker independence",
        }
    return result


def purged_splits(data, n_splits=3):
    for train, valid in TimeSeriesSplit(n_splits=n_splits).split(data):
        train = train[
            data.iloc[train].target_time.to_numpy()
            < data.index[valid[0]].to_datetime64()
        ]
        yield train, valid


def fit_models(train, valid, persistence):
    y = train.target.astype(int).to_numpy() + 1
    if set(y) != {0, 1, 2}:
        raise ValueError("All three target classes required in training fold")
    prior = np.bincount(y, minlength=3) / len(y)
    majority = np.eye(3)[np.repeat(prior.argmax(), len(valid))]
    predictions = {
        "majority": majority,
        "class_prior": np.tile(prior, (len(valid), 1)),
        "persistence": np.eye(3)[np.asarray(persistence, dtype=int) + 1],
    }
    logistic = make_pipeline(
        StandardScaler(), LogisticRegression(max_iter=1000, random_state=SEED)
    )
    logistic.fit(train[FEATURES], y)
    predictions["logistic"] = aligned_proba(logistic, valid[FEATURES])
    # Freeze last 20% of development training for temperature calibration; purge its boundary.
    boundary = int(len(train) * 0.8)
    cal = train.iloc[boundary:]
    fit = train.iloc[:boundary]
    fit = fit[fit.target_time < cal.index[0]]
    if set(fit.target.astype(int) + 1) != {0, 1, 2}:
        raise ValueError("Insufficient class support in calibration training")
    model = XGBClassifier(
        n_estimators=80,
        max_depth=3,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        eval_metric="mlogloss",
        random_state=SEED,
        n_jobs=1,
    )
    model.fit(fit[FEATURES], fit.target.astype(int) + 1)
    raw_cal = aligned_proba(model, cal[FEATURES])
    t = float(
        minimize_scalar(
            lambda value: log_loss(
                cal.target.astype(int) + 1,
                temperature(raw_cal, value),
                labels=[0, 1, 2],
            ),
            bounds=(0.25, 5),
            method="bounded",
        ).x
    )
    predictions["xgboost"] = aligned_proba(model, valid[FEATURES])
    predictions["xgboost_calibrated"] = temperature(predictions["xgboost"], t)
    for name, cols in GROUPS.items():
        ablated = XGBClassifier(**model.get_params())
        ablated.fit(fit[cols], fit.target.astype(int) + 1)
        predictions[f"ablation_{name}"] = aligned_proba(ablated, valid[cols])
    return (
        predictions,
        model,
        t,
        {
            "fit_end": str(fit.index[-1]),
            "fit_target_end": str(fit.target_time.iloc[-1]),
            "calibration_start": str(cal.index[0]),
            "calibration_end": str(cal.index[-1]),
            "fit_samples": len(fit),
            "calibration_samples": len(cal),
        },
    )


def evaluate(
    raw, symbol, *, source, simulated, threshold=0.005, output: Path | None = None
):
    input_metadata = dict(raw.attrs)
    raw = normalize(raw, symbol)
    data = dataset(raw, threshold)
    if len(data) < 300:
        raise ValueError(
            "At least 300 aligned rows required for 3 development folds and final holdout"
        )
    split = int(len(data) * 0.8)
    holdout = data.iloc[split:]
    dev = data.iloc[:split]
    dev = dev[dev.target_time < holdout.index[0]]
    past_direction = generate_labels(raw, threshold).shift(1)
    folds, prediction_rows = [], []
    for i, (tr, va) in enumerate(purged_splits(dev)):
        train, valid = dev.iloc[tr], dev.iloc[va]
        predictions, _, _, boundaries = fit_models(
            train, valid, past_direction.loc[valid.index]
        )
        folds.append(
            {
                "fold": i,
                "train_start": str(train.index[0]),
                "train_end": str(train.index[-1]),
                "max_train_target": str(train.target_time.max()),
                "validation_start": str(valid.index[0]),
                "validation_end": str(valid.index[-1]),
                "boundaries": boundaries,
                "metrics": {
                    name: metrics(valid.target + 1, p)
                    for name, p in predictions.items()
                },
            }
        )
    # Selection frozen on development log loss only. Holdout evaluated once here.
    candidates = ["logistic", "xgboost", "xgboost_calibrated", "class_prior"]
    selection = min(
        candidates,
        key=lambda name: np.mean([f["metrics"][name]["log_loss"] for f in folds]),
    )
    predictions, model, t, boundaries = fit_models(
        dev, holdout, past_direction.loc[holdout.index]
    )
    scores = {name: metrics(holdout.target + 1, p) for name, p in predictions.items()}
    for name, p in predictions.items():
        for date, y, probs in zip(holdout.index, holdout.target + 1, p):
            prediction_rows.append(
                {
                    "symbol": symbol,
                    "session": str(date.date()),
                    "model": name,
                    "target": int(y),
                    **{f"p_{k.lower()}": float(v) for k, v in zip(NAMES, probs)},
                }
            )
    raw_hash = hashlib.sha256(raw.to_csv(index_label="Date").encode()).hexdigest()
    try:
        sha = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    except (OSError, subprocess.CalledProcessError):
        sha = "unknown"
    report = {
        "protocol": "purged-expanding-v1",
        "symbol": symbol,
        "simulated": simulated,
        "source": source,
        "feature_version": VERSION,
        "features": FEATURES,
        "threshold": threshold,
        "horizon_sessions": 1,
        "seed": SEED,
        "git_sha": sha,
        "git_worktree_dirty": bool(
            subprocess.check_output(["git", "status", "--porcelain"], text=True).strip()
        ),
        "training_code_sha256": {
            name: hashlib.sha256(
                (Path(__file__).parent / name).read_bytes()
            ).hexdigest()
            for name in ["evaluation.py", "features.py"]
        },
        "hardware": platform.platform(),
        "packages": {
            n: importlib.metadata.version(n)
            for n in ["numpy", "pandas", "scikit-learn", "xgboost"]
        },
        "data_manifest": {
            "sha256": raw_hash,
            "rows": len(raw),
            "aligned_rows": len(data),
            "start": str(raw.index[0]),
            "end": str(raw.index[-1]),
            "source": source,
            "timezone": "America/New_York session date",
            "adjustment": "split/dividend adjusted snapshot",
            "missing_sessions": len(sessions(raw.index.min(), raw.index.max()))
            - len(raw),
            "currency": "USD",
            "retrieved_at": input_metadata.get("retrieved_at"),
            "input_snapshot": input_metadata.get("input_snapshot"),
            "licensing": "authored synthetic fixture"
            if simulated
            else "local personal research snapshot; no raw redistribution grant",
        },
        "folds": folds,
        "selected_on_development": selection,
        "holdout": {
            "start": str(holdout.index[0]),
            "end": str(holdout.index[-1]),
            "boundaries": boundaries,
            "metrics": scores,
        },
        "temperature": t,
        "verdict": "SYNTHETIC SOFTWARE CHECK ONLY"
        if simulated
        else "EXPERIMENTAL; no investment or profitability claim",
    }
    if output:
        output.mkdir(parents=True, exist_ok=True)
        path = output / f"{symbol}-evaluation.json"
        if path.exists():
            raise FileExistsError(
                "Choose a new evaluation directory; immutable results must not be overwritten"
            )
        path.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
        pd.DataFrame(prediction_rows).to_csv(
            output / f"{symbol}-predictions.csv", index=False
        )
        svg = [
            '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360"><rect width="100%" height="100%" fill="white"/><text x="20" y="25">Reliability: '
            + symbol
            + (" (synthetic)" if simulated else "")
            + '</text><path d="M50 300 L550 50" stroke="gray"/>'
        ]
        for name, color in [("xgboost", "red"), ("xgboost_calibrated", "blue")]:
            pts = " ".join(
                f"{50 + b['confidence'] * 500},{300 - b['accuracy'] * 250}"
                for b in scores[name]["reliability"]
                if b["count"]
            )
            svg.append(
                f'<polyline points="{pts}" fill="none" stroke="{color}"/><text x="60" y="{330 if color == "red" else 350}" fill="{color}">{name}</text>'
            )
        (output / f"{symbol}-reliability.svg").write_text("".join(svg) + "</svg>")
    return report, model
