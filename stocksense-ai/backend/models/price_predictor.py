"""
XGBoost price direction prediction: feature engineering, training, inference.
"""

from __future__ import annotations

import json
import pickle
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import yfinance as yf

_OHLCV = {"Open", "High", "Low", "Close", "Volume"}

_DATA_DIR = Path(__file__).resolve().parent.parent / "data"

_LABEL_TO_XGB = {-1: 0, 0: 1, 1: 2}
_XGB_TO_NAME = {0: "DOWN", 1: "SIDEWAYS", 2: "UP"}


def _ensure_ohlcv(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    if isinstance(out.columns, pd.MultiIndex):
        out = out.droplevel(1, axis=1)
    for c in ("Open", "High", "Low", "Close", "Volume"):
        if c not in out.columns:
            raise ValueError(f"Missing column {c} in DataFrame")
    return out


def engineer_features(df: pd.DataFrame) -> pd.DataFrame:
    """
    Add price, MA, RSI, MACD, Bollinger, volume, volatility features; drop NaN rows.
    """
    d = _ensure_ohlcv(df)
    close = d["Close"].astype(float)
    high = d["High"].astype(float)
    low = d["Low"].astype(float)
    open_ = d["Open"].astype(float)
    volume = d["Volume"].astype(float)

    # Price features
    d = d.copy()
    d["return_1d"] = (close - close.shift(1)) / close.shift(1)
    d["return_5d"] = (close - close.shift(5)) / close.shift(5)
    d["return_10d"] = (close - close.shift(10)) / close.shift(10)
    d["return_20d"] = (close - close.shift(20)) / close.shift(20)
    d["hl_ratio"] = (high - low) / close.replace(0, np.nan)
    d["oc_ratio"] = (close - open_) / open_.replace(0, np.nan)

    # Moving averages
    d["sma_5"] = close.rolling(5).mean()
    d["sma_10"] = close.rolling(10).mean()
    d["sma_20"] = close.rolling(20).mean()
    d["sma_50"] = close.rolling(50).mean()
    d["ema_12"] = close.ewm(span=12, adjust=False).mean()
    d["ema_26"] = close.ewm(span=26, adjust=False).mean()
    d["price_vs_sma20"] = (close - d["sma_20"]) / d["sma_20"].replace(0, np.nan)
    d["price_vs_sma50"] = (close - d["sma_50"]) / d["sma_50"].replace(0, np.nan)
    d["sma_cross"] = (d["sma_5"] > d["sma_20"]).astype(int)

    # RSI (14) — formula as specified
    delta = close.diff()
    gain = delta.clip(lower=0).rolling(14).mean()
    loss = (-delta.clip(upper=0)).rolling(14).mean()
    rs = gain / loss.replace(0, np.nan)
    d["rsi"] = 100 - (100 / (1 + rs))
    d["rsi_signal"] = 0
    d.loc[d["rsi"] < 30, "rsi_signal"] = 1
    d.loc[d["rsi"] > 70, "rsi_signal"] = -1

    # MACD
    d["macd_line"] = d["ema_12"] - d["ema_26"]
    d["macd_signal"] = d["macd_line"].ewm(span=9, adjust=False).mean()
    d["macd_histogram"] = d["macd_line"] - d["macd_signal"]
    d["macd_cross"] = np.where(d["macd_line"] > d["macd_signal"], 1, -1)

    # Bollinger
    d["bb_mid"] = close.rolling(20).mean()
    d["bb_std"] = close.rolling(20).std()
    d["bb_upper"] = d["bb_mid"] + 2 * d["bb_std"]
    d["bb_lower"] = d["bb_mid"] - 2 * d["bb_std"]
    bb_width_den = d["bb_upper"] - d["bb_lower"]
    d["bb_pct"] = np.where(
        bb_width_den != 0,
        (close - d["bb_lower"]) / bb_width_den,
        np.nan,
    )
    d["bb_width"] = bb_width_den / d["bb_mid"].replace(0, np.nan)

    # Volume
    d["volume_sma20"] = volume.rolling(20).mean()
    d["volume_ratio"] = volume / d["volume_sma20"].replace(0, np.nan)
    vol_std = volume.rolling(20).std()
    d["volume_zscore"] = (volume - d["volume_sma20"]) / vol_std.replace(0, np.nan)

    # Volatility
    prev_close = close.shift(1)
    tr1 = high - low
    tr2 = (high - prev_close).abs()
    tr3 = (low - prev_close).abs()
    true_range = pd.concat([tr1, tr2, tr3], axis=1).max(axis=1)
    d["atr"] = true_range.rolling(14).mean()
    d["volatility_20d"] = close.pct_change().rolling(20).std() * np.sqrt(252.0)

    return d.replace([np.inf, -np.inf], np.nan).dropna(how="any")


def generate_labels(df: pd.DataFrame, threshold: float = 0.005) -> pd.Series:
    """
    Next-day direction vs threshold; last row NaN (no future close).
    """
    close = df["Close"].astype(float)
    nxt = close.shift(-1)
    ret = (nxt - close) / close.replace(0, np.nan)
    out = pd.Series(np.nan, index=df.index, dtype=float)
    ok = ret.notna()
    out.loc[ok & (ret > threshold)] = 1.0
    out.loc[ok & (ret < -threshold)] = -1.0
    out.loc[ok & (ret >= -threshold) & (ret <= threshold)] = 0.0
    return out


def _feature_columns(df: pd.DataFrame) -> list[str]:
    return [c for c in df.columns if c not in _OHLCV]


def train_model(ticker: str = "AAPL", period: str = "5y") -> dict:
    from sklearn.metrics import accuracy_score, classification_report
    from sklearn.preprocessing import StandardScaler
    from xgboost import XGBClassifier

    sym = ticker.strip().upper()
    raw = yf.download(sym, period=period, interval="1d", auto_adjust=False, progress=False)
    if raw is None or len(raw) < 80:
        raise ValueError(f"Insufficient data for {sym}")

    df_fe = engineer_features(raw)
    labels = generate_labels(df_fe, threshold=0.005)

    valid = labels.notna()
    X_df = df_fe.loc[valid]
    y_series = labels.loc[valid].astype(int)

    feature_names = _feature_columns(X_df)
    X = X_df[feature_names]
    y_enc = y_series.map(_LABEL_TO_XGB).astype(int)

    n = len(X)
    if n < 50:
        raise ValueError("Not enough rows after alignment for training")

    split = int(n * 0.8)
    X_train, X_test = X.iloc[:split], X.iloc[split:]
    y_train, y_test = y_enc.iloc[:split], y_enc.iloc[split:]

    scaler = StandardScaler()
    X_train_s = scaler.fit_transform(X_train)
    X_test_s = scaler.transform(X_test)

    clf = XGBClassifier(
        n_estimators=300,
        max_depth=5,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        eval_metric="mlogloss",
        random_state=42,
        n_jobs=1,
    )
    clf.fit(X_train_s, y_train)

    y_pred = clf.predict(X_test_s)
    acc = float(accuracy_score(y_test, y_pred))
    print(classification_report(y_test, y_pred, zero_division=0))

    _DATA_DIR.mkdir(parents=True, exist_ok=True)
    trained_at = datetime.now(timezone.utc).isoformat()

    meta = {
        "ticker": sym,
        "trained_at": trained_at,
        "accuracy": round(acc, 6),
        "test_size": int(len(X_test)),
        "period": period,
        "n_features": len(feature_names),
        "train_samples": int(len(X_train)),
        "test_samples": int(len(X_test)),
    }

    with open(_DATA_DIR / f"model_{sym}.pkl", "wb") as f:
        pickle.dump(clf, f)
    with open(_DATA_DIR / f"scaler_{sym}.pkl", "wb") as f:
        pickle.dump(scaler, f)
    with open(_DATA_DIR / f"features_{sym}.json", "w", encoding="utf-8") as f:
        json.dump(feature_names, f, indent=2)
    with open(_DATA_DIR / f"metadata_{sym}.json", "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    print(
        f"✅ Model trained for {sym}: {acc:.1%} accuracy on {len(X_test)} test samples"
    )
    return meta


def predict(ticker: str) -> dict:
    sym = ticker.strip().upper()
    model_path = _DATA_DIR / f"model_{sym}.pkl"
    if not model_path.exists():
        raise FileNotFoundError(f"No trained model for {sym}: {model_path}")

    with open(model_path, "rb") as f:
        model = pickle.load(f)
    try:
        model.set_params(n_jobs=1)
    except (AttributeError, TypeError, ValueError):
        pass
    with open(_DATA_DIR / f"scaler_{sym}.pkl", "rb") as f:
        scaler = pickle.load(f)
    with open(_DATA_DIR / f"features_{sym}.json", encoding="utf-8") as f:
        feature_names: list[str] = json.load(f)
    with open(_DATA_DIR / f"metadata_{sym}.json", encoding="utf-8") as f:
        metadata = json.load(f)

    raw = yf.download(sym, period="6mo", interval="1d", auto_adjust=False, progress=False)
    if raw is None or len(raw) < 60:
        raise ValueError(f"Insufficient recent data for {sym}")

    df_fe = engineer_features(raw)
    if len(df_fe) == 0:
        raise ValueError("Feature engineering produced no rows")

    last = df_fe.iloc[-1]
    row = []
    for name in feature_names:
        if name not in last.index:
            raise KeyError(f"Missing feature {name} in engineered row")
        row.append(float(last[name]))
    X_live = scaler.transform(pd.DataFrame([row], columns=feature_names))
    probas = model.predict_proba(X_live)[0]
    # Order: class 0, 1, 2
    p_down = float(probas[0])
    p_sideways = float(probas[1])
    p_up = float(probas[2])
    pred_idx = int(np.argmax(probas))
    confidence = float(probas[pred_idx])
    prediction = _XGB_TO_NAME[pred_idx]

    return {
        "ticker": sym,
        "prediction": prediction,
        "confidence": round(confidence, 4),
        "probabilities": {
            "up": round(p_up, 4),
            "sideways": round(p_sideways, 4),
            "down": round(p_down, 4),
        },
        "predicted_at": datetime.now(timezone.utc).isoformat(),
        "model_accuracy": metadata.get("accuracy"),
        "model_trained_at": metadata.get("trained_at"),
        "features_used": len(feature_names),
        "train_samples": metadata.get("train_samples"),
        "test_samples": metadata.get("test_samples"),
    }


if __name__ == "__main__":
    print("Training baseline model for AAPL...")
    result = train_model("AAPL", period="5y")
    print(result)
