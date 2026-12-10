"""Local owner model controls, report summaries and immutable training snapshots."""

import hashlib
import json
import uuid
from datetime import datetime, timezone

from models.readiness import readiness
from models.registry import load, promote, root
from runtime import settings

from services.market import market


def metrics_summary(metrics):
    keys = [
        "samples",
        "accuracy",
        "balanced_accuracy",
        "log_loss",
        "brier_multiclass_sum",
        "accuracy_block_bootstrap_95",
        "reliability",
    ]
    return {
        name: {k: value.get(k) for k in keys}
        for name, value in metrics.items()
        if name
        in ["majority", "class_prior", "persistence", "logistic", "xgboost_calibrated"]
    }


def catalog(symbol):
    base = root(symbol)
    try:
        active = json.loads((base / "current.json").read_text()).get("version")
    except (ValueError, OSError):
        active = None
    versions = []
    for path in sorted(base.glob("*/metadata.json"))[-50:]:
        version = path.parent.name
        try:
            _, m = load(symbol, version)
            report = m.get("report", {})
            versions.append(
                {
                    "version": version,
                    "active": version == active,
                    "status": m["status"],
                    "trained_at": m["trained_at"],
                    "simulated": m["simulated"],
                    "compatible": True,
                    "readiness": readiness(m),
                    "source": report.get("source"),
                    "data": report.get("data_manifest", {}),
                    "selected_on_development": report.get("selected_on_development"),
                    "holdout": {
                        "start": report.get("holdout", {}).get("start"),
                        "end": report.get("holdout", {}).get("end"),
                        "metrics": metrics_summary(
                            report.get("holdout", {}).get("metrics", {})
                        ),
                    },
                    "folds": [
                        {
                            "fold": f.get("fold"),
                            "start": f.get("validation_start"),
                            "end": f.get("validation_end"),
                            "metrics": metrics_summary(f.get("metrics", {})),
                        }
                        for f in report.get("folds", [])
                    ],
                }
            )
        except (ValueError, KeyError, OSError, TypeError):
            versions.append(
                {
                    "version": version,
                    "active": version == active,
                    "compatible": False,
                    "readiness": {
                        "eligible": False,
                        "reasons": ["Artifact is incompatible, corrupt or unreadable."],
                    },
                }
            )
    return {
        "ticker": symbol,
        "active_version": active,
        "versions": versions,
        "training_enabled": settings.training_enabled and not settings.public,
        "management_allowed": not settings.public and not settings.demo,
        "note": "Activation requires explicit action and the research-readiness checks. Training does not activate models.",
    }


def activate(symbol, version):
    _, metadata = load(symbol, version)
    gate = readiness(metadata)
    if not gate["eligible"]:
        return {"activated": False, "readiness": gate}
    # Only the checked artifact is promoted, never an implicit newest version.
    promote(symbol, version, allow_experimental=True)
    return {"activated": True, "version": version, "readiness": gate}


def prepare_snapshot(symbol):
    raw = market.history(symbol, full=True)
    if raw.attrs.get("stale"):
        raise ValueError(
            "Training snapshot is stale; wait for a complete current source session."
        )
    snapshot = uuid.uuid4().hex
    directory = settings.data_dir / "datasets" / symbol / snapshot
    directory.mkdir(parents=True)
    data = raw.to_csv(index_label="Date")
    (directory / f"{symbol}.csv").write_text(data)
    (directory / "manifest.json").write_text(
        json.dumps(
            {
                "retrieved_at": datetime.now(timezone.utc).isoformat(),
                "datasets": {
                    symbol: {
                        "sha256": hashlib.sha256(data.encode()).hexdigest(),
                        "source": raw.attrs.get("source"),
                    }
                },
            }
        )
    )
    return snapshot
