"""Causal feature contract v2, shared by charts, evaluation and inference."""

import numpy as np
import pandas as pd
from services.market import normalize, sessions

VERSION = "causal-ratios-v2"
FEATURES = [
    "return_1d",
    "return_5d",
    "return_10d",
    "return_20d",
    "hl_ratio",
    "oc_ratio",
    "price_vs_sma20",
    "price_vs_sma50",
    "rsi",
    "macd_ratio",
    "macd_hist_ratio",
    "bb_pct",
    "bb_width",
    "volume_ratio",
    "volume_zscore",
    "atr_ratio",
    "volatility_20d",
]
GROUPS = {
    "returns": FEATURES[:6],
    "technical": FEATURES[6:13],
    "volume_volatility": FEATURES[13:],
}


def rsi(close: pd.Series, period=14) -> pd.Series:
    delta = close.diff()
    gain = (
        delta.clip(lower=0)
        .ewm(alpha=1 / period, adjust=False, min_periods=period)
        .mean()
    )
    loss = (
        (-delta.clip(upper=0))
        .ewm(alpha=1 / period, adjust=False, min_periods=period)
        .mean()
    )
    result = 100 - 100 / (1 + gain / loss.replace(0, np.nan))
    result = result.mask((loss == 0) & (gain > 0), 100)
    return result.mask((loss == 0) & (gain == 0), 50)


def indicators(d: pd.DataFrame) -> pd.DataFrame:
    d = d.reindex(sessions(d.index.min(), d.index.max()))
    c = d.Close
    out = pd.DataFrame(index=d.index)
    out["rsi"] = rsi(c)
    out["sma_20"], out["sma_50"] = c.rolling(20).mean(), c.rolling(50).mean()
    out["ema_20"] = c.ewm(span=20, adjust=False).mean()
    out["macd"] = (
        c.ewm(span=12, adjust=False).mean() - c.ewm(span=26, adjust=False).mean()
    )
    out["macd_signal"] = out.macd.ewm(span=9, adjust=False).mean()
    out["macd_histogram"] = out.macd - out.macd_signal
    out["bb_middle"] = out.sma_20
    out["bb_upper"], out["bb_lower"] = (
        out.sma_20 + 2 * c.rolling(20).std(),
        out.sma_20 - 2 * c.rolling(20).std(),
    )
    return out


def engineer_features(raw: pd.DataFrame) -> pd.DataFrame:
    d = normalize(raw)
    # Reindex expected sessions: gaps invalidate rolling windows and labels; never fill.
    d = d.reindex(sessions(d.index.min(), d.index.max()))
    c, v = d.Close, d.Volume
    ind = indicators(d)
    out = pd.DataFrame(index=d.index)
    for k in [1, 5, 10, 20]:
        out[f"return_{k}d"] = c.pct_change(k, fill_method=None)
    out["hl_ratio"], out["oc_ratio"] = (d.High - d.Low) / c, (c - d.Open) / d.Open
    for k in [20, 50]:
        out[f"price_vs_sma{k}"] = c / ind[f"sma_{k}"] - 1
    out["rsi"] = ind.rsi
    out["macd_ratio"], out["macd_hist_ratio"] = ind.macd / c, ind.macd_histogram / c
    width = ind.bb_upper - ind.bb_lower
    out["bb_pct"] = ((c - ind.bb_lower) / width.replace(0, np.nan)).mask(
        width == 0, 0.5
    )
    out["bb_width"] = width / ind.bb_middle
    out["volume_ratio"] = v / v.rolling(20).mean().replace(0, np.nan)
    std = v.rolling(20).std()
    out["volume_zscore"] = ((v - v.rolling(20).mean()) / std.replace(0, np.nan)).mask(
        std == 0, 0
    )
    tr = pd.concat(
        [d.High - d.Low, (d.High - c.shift()).abs(), (d.Low - c.shift()).abs()], axis=1
    ).max(axis=1)
    out["atr_ratio"] = tr.rolling(14).mean() / c
    out["volatility_20d"] = c.pct_change(fill_method=None).rolling(20).std() * np.sqrt(
        252
    )
    # Require a complete causal lookback, also after gaps. No stale last-valid row inference.
    out.loc[d.Close.rolling(50).count() < 50, :] = np.nan
    return out[FEATURES].replace([np.inf, -np.inf], np.nan).astype("float64")


def generate_labels(raw: pd.DataFrame, threshold: float = 0.005) -> pd.Series:
    if not np.isfinite(threshold) or not 0 < threshold < 1:
        raise ValueError("Threshold must be finite and between 0 and 1")
    d = normalize(raw)
    c = d.Close.reindex(sessions(d.index.min(), d.index.max()))
    ret = c.shift(-1) / c - 1
    labels = pd.Series(np.nan, index=c.index, name="target")
    # Return codes retained for compatibility: -1 DOWN, 0 SIDEWAYS, 1 UP.
    labels.loc[ret.notna()] = np.select(
        [ret[ret.notna()] > threshold + 1e-12, ret[ret.notna()] < -threshold - 1e-12],
        [1, -1],
        default=0,
    )
    return labels


def dataset(raw: pd.DataFrame, threshold=0.005) -> pd.DataFrame:
    # Labels originate on the full raw calendar BEFORE any feature rows are removed.
    y = generate_labels(raw, threshold)
    x = engineer_features(raw)
    result = x.join(y)
    result["target_time"] = [
        pd.Timestamp(t).tz_localize(None) for t in [*result.index[1:], pd.NaT]
    ]
    return result.dropna(subset=FEATURES + ["target", "target_time"])
