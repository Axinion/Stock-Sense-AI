import numpy as np
import pandas as pd
import pytest
from models.evaluation import aligned_proba, metrics, purged_splits, temperature
from models.features import (
    FEATURES,
    dataset,
    engineer_features,
    generate_labels,
    indicators,
    rsi,
)
from pandas.testing import assert_frame_equal
from services.market import completed_daily, next_session, normalize


def test_prefix_invariance(raw):
    a = engineer_features(raw.iloc[:300])
    b = engineer_features(raw)
    assert_frame_equal(a, b.loc[a.index], check_freq=False)


def test_future_mutation_does_not_change_past(raw):
    features = engineer_features(raw)
    changed = raw.copy()
    changed.iloc[400:, :4] *= 2
    assert_frame_equal(features.iloc[:400], engineer_features(changed).iloc[:400])


def test_labels_not_shifted_by_missing_feature_rows(raw):
    # Zero volume invalidates the volume ratio; label must still point to next raw session.
    raw.loc[raw.index[80:101], "Volume"] = 0
    expected = generate_labels(raw)
    data = dataset(raw)
    assert data.target.equals(expected.loc[data.index])
    assert raw.index[99] not in data.index
    assert pd.isna(expected.iloc[-1])


def test_labels_reject_gaps(raw):
    missing = raw.index[100]
    gapped = raw.drop(missing)
    labels = generate_labels(gapped)
    assert pd.isna(labels.loc[raw.index[99]]) and pd.isna(labels.loc[missing])
    assert engineer_features(gapped).loc[raw.index[101:149]].isna().all().all()


def test_threshold_inclusive(raw):
    d = raw.iloc[:4].copy()
    prices = [100, 100.5, 99.9975, 101]
    for col in ["Open", "Close"]:
        d[col] = prices
    d.High = np.array(prices) * 1.01
    d.Low = np.array(prices) * 0.99
    y = generate_labels(d)
    assert y.iloc[:3].tolist() == [0, 0, 1]


@pytest.mark.parametrize("threshold", [0, -1, float("nan"), 1])
def test_bad_threshold(raw, threshold):
    with pytest.raises(ValueError):
        generate_labels(raw, threshold)


@pytest.mark.parametrize("direction,expected", [(0, 50), (1, 100), (-1, 0)])
def test_rsi_edges(direction, expected):
    s = pd.Series(100 + direction * np.arange(70), dtype=float)
    assert rsi(s).iloc[-1] == expected


def test_flat_features_are_finite(raw):
    for c in ["Open", "High", "Low", "Close"]:
        raw[c] = 100.0
    raw.Volume = 1000.0
    assert np.isfinite(engineer_features(raw).iloc[-1]).all()


def test_feature_allowlist(raw):
    raw["Adj Close"] = 1e9
    raw["future_target"] = 42
    assert list(engineer_features(raw)) == FEATURES


def test_boundary_purge(raw):
    data = dataset(raw)
    for train, valid in purged_splits(data):
        assert data.iloc[train].target_time.max() < data.index[valid[0]]


def test_no_partial_bar_and_holiday(raw):
    d = raw.loc["2020-07-01":"2020-07-07"]
    assert pd.Timestamp("2020-07-03") not in d.index
    kept = completed_daily(d, pd.Timestamp("2020-07-02T16:00Z"))
    assert kept.index[-1] == pd.Timestamp("2020-07-01")
    assert next_session("2020-07-02") == pd.Timestamp("2020-07-06")


@pytest.mark.parametrize(
    "change",
    ["duplicate", "nan", "negative_volume", "bad_high", "missing", "empty", "holiday"],
)
def test_bad_frames(raw, change):
    if change == "duplicate":
        raw = pd.concat([raw, raw.iloc[:1]])
    if change == "nan":
        raw.iloc[50, 0] = np.nan
    if change == "negative_volume":
        raw.iloc[50, 4] = -1
    if change == "bad_high":
        raw.iloc[50, 1] = 1
    if change == "missing":
        raw = raw.drop(columns="Open")
    if change == "empty":
        raw = raw.iloc[:0]
    if change == "holiday":
        raw.index = raw.index.where(
            raw.index != raw.index[0], pd.Timestamp("2020-07-04")
        )
    with pytest.raises(ValueError):
        normalize(raw)


def test_normalize_multiindex_and_sort(raw):
    d = raw.iloc[::-1].copy()
    d.columns = pd.MultiIndex.from_product([d.columns, ["AAPL"]])
    assert_frame_equal(normalize(d, "AAPL"), normalize(raw), check_names=False)
    with pytest.raises(ValueError):
        normalize(d, "MSFT")
    d = pd.concat({"AAPL": raw, "MSFT": raw}, axis=1)
    with pytest.raises(ValueError):
        normalize(d)


def test_adjusted_split_scale_invariance(raw):
    other = raw.copy()
    other.iloc[:, :4] *= 0.5
    a, b = engineer_features(raw), engineer_features(other)
    assert_frame_equal(a, b)


def test_metrics_known():
    y = np.array([0, 1, 2])
    p = np.eye(3)
    out = metrics(y, p)
    assert out["accuracy"] == 1 and out["brier_multiclass_sum"] == 0
    assert out["confusion_matrix"] == [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
    assert out["accuracy_block_bootstrap_95"] == [1, 1]
    assert np.allclose(temperature(np.ones((2, 3)) / 3, 4), 1 / 3)


def test_class_mapping_absent():
    class M:
        classes_ = np.array([2, 0])

        def predict_proba(self, x):
            return np.array([[0.7, 0.3]])

    assert np.allclose(aligned_proba(M(), [1]), [[0.3, 0, 0.7]])


def test_display_training_rsi_agree(raw):
    assert engineer_features(raw).rsi.equals(indicators(raw).rsi)


def test_dst_early_close_and_staleness(raw):
    from services.market import latest_completed_session

    assert latest_completed_session(pd.Timestamp("2026-11-27T17:59Z")) == pd.Timestamp(
        "2026-11-25"
    )
    assert latest_completed_session(pd.Timestamp("2026-11-27T18:01Z")) == pd.Timestamp(
        "2026-11-27"
    )
    assert latest_completed_session(pd.Timestamp("2026-03-09T19:59Z")) == pd.Timestamp(
        "2026-03-06"
    )
    assert latest_completed_session(pd.Timestamp("2026-03-09T20:01Z")) == pd.Timestamp(
        "2026-03-09"
    )


def test_indicator_calendar_gap_parity(raw):
    gapped = raw.drop(raw.index[100])
    actual = engineer_features(gapped).rsi
    expected = indicators(gapped).rsi
    mask = actual.notna()
    assert np.allclose(actual[mask], expected[mask])


def test_scaler_fit_is_train_only(raw, monkeypatch):
    from models.evaluation import fit_models
    from sklearn.preprocessing import StandardScaler

    seen = []
    original = StandardScaler.fit

    def record(self, x, y=None, **kwargs):
        seen.append(x.index.max())
        return original(self, x, y, **kwargs)

    monkeypatch.setattr(StandardScaler, "fit", record)
    data = dataset(raw)
    train, valid = data.iloc[:350], data.iloc[351:400]
    fit_models(train, valid, generate_labels(raw).shift(1).loc[valid.index])
    assert seen == [train.index.max()]
    assert seen[0] < valid.index.min()
