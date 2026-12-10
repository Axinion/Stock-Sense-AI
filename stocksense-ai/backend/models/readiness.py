"""Conservative, versioned research gates; passing is not evidence of profitability."""

import math

POLICY = "research-readiness-v1"


def calibration_error(metric):
    bins = metric.get("reliability") or []
    count = sum(b.get("count", 0) for b in bins)
    if not count:
        return None
    return (
        sum(
            b["count"] * abs(b["confidence"] - b["accuracy"])
            for b in bins
            if b.get("count")
        )
        / count
    )


def readiness(metadata):
    reasons = []
    report = metadata.get("report", {})
    folds = report.get("folds", [])
    scores = report.get("holdout", {}).get("metrics", {})
    model = scores.get("xgboost_calibrated", {})
    prior = scores.get("class_prior", {})
    majority = scores.get("majority", {})
    ece = None
    try:
        ece = calibration_error(model)
        if metadata.get("simulated"):
            reasons.append("Synthetic models cannot be activated for market forecasts.")
        if report.get("protocol") != "purged-expanding-v1" or len(folds) < 3:
            reasons.append("Three chronological purged evaluation folds are required.")
        comparisons = [
            (
                f["metrics"]["xgboost_calibrated"]["log_loss"],
                f["metrics"]["class_prior"]["log_loss"],
            )
            for f in folds
        ]
        numbers = [v for pair in comparisons for v in pair] + [
            model["log_loss"],
            prior["log_loss"],
            model["accuracy"],
            majority["accuracy"],
        ]
        if not all(math.isfinite(float(v)) for v in numbers):
            raise ValueError("nonfinite metrics")
        if (
            len(comparisons) < 3
            or sum(m < p for m, p in comparisons) < 2
            or sum(m - p for m, p in comparisons) >= 0
        ):
            reasons.append(
                "Development probability loss must beat class priors on average and in at least two folds."
            )
        if model.get("samples", 0) < 200:
            reasons.append("At least 200 held-out observations are required.")
        if model["log_loss"] >= prior["log_loss"]:
            reasons.append(
                "Held-out probability loss does not beat the class-prior baseline."
            )
        if model["accuracy"] < majority["accuracy"] + 0.02:
            reasons.append(
                "Held-out accuracy must exceed the majority baseline by 2 percentage points."
            )
        if ece is None or not math.isfinite(ece) or ece > 0.10:
            reasons.append(
                "Held-out confidence calibration error must be at most 0.10."
            )
        for fold in folds:
            if fold["max_train_target"] >= fold["validation_start"]:
                reasons.append(
                    "Evaluation contains an overlapping training/validation boundary."
                )
                break
    except (KeyError, TypeError, ValueError, ZeroDivisionError):
        reasons.append(
            "Evaluation metrics or chronological boundaries are missing or invalid."
        )
    return {
        "policy": POLICY,
        "eligible": not reasons,
        "reasons": reasons,
        "calibration_error": ece,
        "note": "Fixed research screening thresholds, not a statistical significance test or a profitability guarantee. Repeated tuning on the holdout invalidates its independence.",
    }
