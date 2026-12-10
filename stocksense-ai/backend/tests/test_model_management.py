"""Model readiness, explicit activation, forward-only records and abstention."""

import copy
import json
from datetime import datetime, timezone

import numpy as np
import pandas as pd
import pytest
from config import settings
from models.readiness import readiness
from models.registry import load, save
from services import forecast_log as log
from services import model_management as manager


def report():
    metric = {
        "samples": 300,
        "accuracy": 0.70,
        "balanced_accuracy": 0.68,
        "log_loss": 0.7,
        "brier_multiclass_sum": 0.4,
        "reliability": [
            {"lower": 0.6, "count": 300, "confidence": 0.7, "accuracy": 0.7}
        ],
    }
    scores = {
        "xgboost_calibrated": metric,
        "class_prior": {**metric, "accuracy": 0.4, "log_loss": 1.1},
        "majority": {**metric, "accuracy": 0.4},
    }
    return {
        "protocol": "purged-expanding-v1",
        "simulated": False,
        "temperature": 1.0,
        "source": "test fixture",
        "selected_on_development": "xgboost_calibrated",
        "threshold": 0.005,
        "data_manifest": {"start": "2015-01-02", "end": "2026-12-08"},
        "folds": [
            {
                "fold": i,
                "max_train_target": "2020-01-01",
                "validation_start": "2020-01-02",
                "validation_end": "2020-03-01",
                "metrics": copy.deepcopy(scores),
            }
            for i in range(3)
        ],
        "holdout": {"start": "2025-01-01", "end": "2026-12-08", "metrics": scores},
    }


@pytest.mark.parametrize(
    "change",
    ["synthetic", "folds", "overlap", "calibration", "baseline", "small", "invalid"],
)
def test_readiness_fails_closed(change):
    meta = {"simulated": False, "report": report()}
    assert readiness(meta)["eligible"]
    if change == "synthetic":
        meta["simulated"] = True
    if change == "folds":
        meta["report"]["folds"] = []
    if change == "overlap":
        meta["report"]["folds"][0]["max_train_target"] = "2020-01-03"
    metric = meta["report"]["holdout"]["metrics"]["xgboost_calibrated"]
    if change == "calibration":
        metric["reliability"][0]["accuracy"] = 0.3
    if change == "baseline":
        metric["log_loss"] = 1.5
    if change == "small":
        metric["samples"] = 20
    if change == "invalid":
        metric["log_loss"] = float("nan")
    assert not readiness(meta)["eligible"] and readiness(meta)["reasons"]


def test_manager_explicit_activation_and_private_controls(client, monkeypatch):
    from models.features import FEATURES
    from models.registry import root
    from xgboost import XGBClassifier

    monkeypatch.setattr(settings, "demo", False)
    model = XGBClassifier(n_estimators=2, n_jobs=1).fit(
        pd.DataFrame(
            np.random.default_rng(0).normal(size=(30, len(FEATURES))), columns=FEATURES
        ),
        np.tile([0, 1, 2], 10),
    )
    meta = save("AAPL", model, report())
    # Saving/training never creates the active pointer.
    assert not (root("AAPL") / "current.json").exists()
    catalog = client.get("/api/predict/management/AAPL").json()
    assert catalog["versions"][0]["readiness"]["eligible"]
    assert not catalog["active_version"]
    version = meta["version"]
    response = client.post(f"/api/predict/management/AAPL/activate/{version}")
    assert response.status_code == 200 and load("AAPL")[1]["version"] == version
    client.post("/api/predict/management/AAPL/deactivate").raise_for_status()
    assert not (root("AAPL") / "current.json").exists()
    bad = report()
    bad["holdout"]["metrics"]["xgboost_calibrated"]["accuracy"] = 0.3
    badmeta = save("AAPL", model, bad)
    assert (
        client.post(
            f"/api/predict/management/AAPL/activate/{badmeta['version']}"
        ).status_code
        == 409
    )
    assert not (root("AAPL") / "current.json").exists()
    enabled = client.post("/api/predict/management/training", json={"enabled": True})
    assert enabled.status_code == 200 and settings.training_enabled
    assert not (root("AAPL") / "current.json").exists()
    monkeypatch.setattr(settings, "public", True)
    assert (
        client.post(f"/api/predict/management/AAPL/activate/{version}").status_code
        == 403
    )
    assert client.get("/api/predict/management/AAPL").status_code == 403


def payload():
    return {
        "ticker": "AAPL",
        "model_version": "v1",
        "forecast_origin": "2026-12-08",
        "target_session": "2026-12-09",
        "prediction": "UP",
        "decision": "issued",
        "probabilities": {"down": 0.1, "sideways": 0.2, "up": 0.7},
        "threshold": 0.005,
        "stale": False,
    }


def test_prospective_first_write_only_and_scoring(monkeypatch):
    monkeypatch.setattr(settings, "demo", False)
    monkeypatch.setattr(
        log, "now", lambda: datetime(2026, 12, 9, 12, tzinfo=timezone.utc)
    )
    p = payload()
    first = log.record(p)
    assert first["status"] == "recorded"
    changed = {**p, "prediction": "DOWN"}
    assert log.record(changed)["id"] == first["id"]
    assert log.list_forecasts("AAPL")["forecasts"][0]["prediction"] == "UP"
    raw = pd.DataFrame(
        {"Close": [100, 102]}, index=pd.to_datetime(["2026-12-08", "2026-12-09"])
    )
    assert log.score("AAPL", raw)["scored"] == 0
    monkeypatch.setattr(
        log, "now", lambda: datetime(2026, 12, 9, 22, tzinfo=timezone.utc)
    )
    result = log.score("AAPL", raw)
    assert result["scored"] == 1 and result["summary"]["accuracy"] == 1
    assert result["forecasts"][0]["outcome"]["direction"] == "UP"
    raw.Close = 50
    assert log.score("AAPL", raw)["scored"] == 0
    assert log.list_forecasts("AAPL")["forecasts"][0]["outcome"]["target_close"] == 102
    assert log.record({**p, "model_version": "v2"})["status"] == "not_recorded"
    assert log.record({**p, "stale": True})["status"] == "not_recorded"
    monkeypatch.setattr(settings, "demo", True)
    assert log.record(p)["status"] == "not_recorded"


def test_abstention_and_unrecorded_stale_data(raw, monkeypatch):
    from models import price_predictor as predictor
    from models.features import FEATURES
    from xgboost import XGBClassifier

    monkeypatch.setattr(settings, "demo", False)
    m = XGBClassifier(n_estimators=2, n_jobs=1).fit(
        pd.DataFrame(np.zeros((30, len(FEATURES))), columns=FEATURES),
        np.tile([0, 1, 2], 10),
    )
    r = report()
    r["data_manifest"]["start"] = str(raw.index[0].date())
    meta = save("AAPL", m, r)
    from models.registry import promote

    promote("AAPL", meta["version"], allow_experimental=True)
    raw.attrs["stale"] = True
    monkeypatch.setattr(predictor.market, "history", lambda *a, **k: raw.copy())
    predictor._prediction_cache.clear()
    result = predictor.predict("AAPL")
    assert (
        result["decision"] == "abstained"
        and result["prediction"] == "INSUFFICIENT_EVIDENCE"
    )
    assert any("stale" in reason for reason in result["abstention_reasons"])
    assert any("too weak" in reason for reason in result["abstention_reasons"])
    assert result["tracking"]["status"] == "not_recorded"


def test_snapshot_refuses_stale_and_records_hash(raw, monkeypatch):
    monkeypatch.setattr(manager.market, "history", lambda *a, **k: raw.copy())
    raw.attrs["stale"] = True
    with pytest.raises(ValueError, match="stale"):
        manager.prepare_snapshot("AAPL")
    raw.attrs["stale"] = False
    version = manager.prepare_snapshot("AAPL")
    path = settings.data_dir / "datasets" / "AAPL" / version
    assert (path / "AAPL.csv").exists()
    assert json.loads((path / "manifest.json").read_text())["datasets"]["AAPL"][
        "sha256"
    ]


def test_snapshot_training_saves_in_same_registry_without_activation(raw, monkeypatch):
    from services.jobs import train_child

    monkeypatch.setattr(settings, "demo", False)
    monkeypatch.setattr(manager.market, "history", lambda *a, **k: raw.copy())
    snapshot = manager.prepare_snapshot("AAPL")
    train_child(
        {"id": "integration-training", "ticker": "AAPL", "snapshot_id": snapshot}
    )
    result = manager.catalog("AAPL")
    assert len(result["versions"]) == 1 and result["active_version"] is None
    model = result["versions"][0]
    assert model["compatible"] and not model["simulated"]
    assert len(model["folds"]) == 3 and model["holdout"]["metrics"]
    assert "private immutable" in model["source"]


def test_fresh_strong_forecast_is_issued_and_recorded(monkeypatch):
    from models import price_predictor as predictor
    from models.features import FEATURES
    from models.registry import promote
    from services.market import synthetic
    from xgboost import XGBClassifier

    monkeypatch.setattr(settings, "demo", False)
    raw = synthetic("AAPL", end="2026-12-08")
    raw.attrs.update(stale=False, simulated=False)
    r = report()
    r["data_manifest"]["start"] = str(raw.index[0].date())
    model = XGBClassifier(n_estimators=2, n_jobs=1).fit(
        pd.DataFrame(np.zeros((30, len(FEATURES))), columns=FEATURES),
        np.tile([0, 1, 2], 10),
    )
    meta = save("AAPL", model, r)
    promote("AAPL", meta["version"], allow_experimental=True)
    monkeypatch.setattr(predictor.market, "history", lambda *a, **k: raw.copy())
    monkeypatch.setattr(
        predictor, "aligned_proba", lambda *a: np.array([[0.1, 0.2, 0.7]])
    )
    moment = datetime(2026, 12, 9, 12, tzinfo=timezone.utc)

    class Clock:
        @staticmethod
        def now(*args):
            return moment

    monkeypatch.setattr(predictor, "datetime", Clock)
    monkeypatch.setattr(log, "now", lambda: moment)
    predictor._prediction_cache.clear()
    result = predictor.predict("AAPL")
    assert result["prediction"] == "UP" and result["decision"] == "issued"
    assert result["tracking"]["status"] == "recorded"
    assert log.list_forecasts("AAPL")["summary"]["total"] == 1
