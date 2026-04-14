import time
from typing import Any

import numpy as np
import pandas as pd
import yfinance as yf
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse

router = APIRouter()

_CACHE: dict[str, tuple[Any, float]] = {}
_CACHE_TTL = 60.0

VALID_PERIODS = frozenset({"1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y"})
VALID_INTERVALS = frozenset({"1m", "5m", "15m", "30m", "1h", "1d", "1wk", "1mo"})


def _cache_get(key: str) -> Any | None:
    entry = _CACHE.get(key)
    if not entry:
        return None
    data, ts = entry
    if time.time() - ts >= _CACHE_TTL:
        del _CACHE[key]
        return None
    return data


def _cache_set(key: str, data: Any) -> None:
    _CACHE[key] = (data, time.time())


def _nan_to_null(obj: Any) -> Any:
    if isinstance(obj, float) and (np.isnan(obj) or np.isinf(obj)):
        return None
    if isinstance(obj, dict):
        return {k: _nan_to_null(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_nan_to_null(x) for x in obj]
    return obj


def _rsi(close: pd.Series, period: int = 14) -> pd.Series:
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = gain.ewm(alpha=1.0 / period, adjust=False, min_periods=period).mean()
    avg_loss = loss.ewm(alpha=1.0 / period, adjust=False, min_periods=period).mean()
    rs = avg_gain / avg_loss.replace(0, np.nan)
    return 100.0 - (100.0 / (1.0 + rs))


def _macd(close: pd.Series) -> tuple[pd.Series, pd.Series, pd.Series]:
    ema12 = close.ewm(span=12, adjust=False).mean()
    ema26 = close.ewm(span=26, adjust=False).mean()
    macd_line = ema12 - ema26
    signal = macd_line.ewm(span=9, adjust=False).mean()
    histogram = macd_line - signal
    return macd_line, signal, histogram


@router.get("/")
def root():
    """Stub module root for API discovery."""
    return {"module": "stocks", "status": "ready"}


@router.get("/info/{ticker}")
def get_ticker_info(ticker: str):
    """
    Company profile fields from yfinance (sector, industry, country, exchange).
    """
    sym = ticker.strip().upper()
    cache_key = f"info:{sym}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached

    try:
        t = yf.Ticker(sym)
        info = t.info or {}
        payload = {
            "sector": info.get("sector") or None,
            "industry": info.get("industry") or None,
            "country": info.get("country") or None,
            "exchange": info.get("exchange") or info.get("fullExchangeName") or None,
        }
        payload = _nan_to_null(payload)
        _cache_set(cache_key, payload)
        return payload
    except Exception:
        return JSONResponse(
            status_code=404,
            content={"error": "Ticker not found"},
        )


@router.get("/quote/{ticker}")
def get_quote(ticker: str):
    """
    Return current quote and key fundamentals for a symbol via yfinance.
    """
    sym = ticker.strip().upper()
    cache_key = f"quote:{sym}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached

    try:
        t = yf.Ticker(sym)
        info = t.info or {}
        fast_d: dict = {}
        try:
            fi = getattr(t, "fast_info", None)
            if fi is not None:
                fast_d = dict(fi)
        except Exception:
            fast_d = {}

        def _num(*keys, default=None):
            for k in keys:
                if k in info and info[k] is not None:
                    try:
                        return float(info[k])
                    except (TypeError, ValueError):
                        continue
                if k in fast_d and fast_d[k] is not None:
                    try:
                        return float(fast_d[k])
                    except (TypeError, ValueError):
                        continue
            return default

        def _str_key(*keys, default=""):
            for k in keys:
                v = info.get(k)
                if v is not None and str(v).strip():
                    return str(v)
            return default

        current = _num("currentPrice", "regularMarketPrice", "last_price")
        prev_close = _num("previousClose", "regularMarketPreviousClose")

        if current is None:
            hist = t.history(period="5d", interval="1d")
            if hist is not None and not hist.empty and "Close" in hist.columns:
                current = float(hist["Close"].iloc[-1])
            else:
                return JSONResponse(
                    status_code=404,
                    content={"error": "Ticker not found"},
                )

        if prev_close is None:
            prev_close = current

        pct = None
        if prev_close and prev_close != 0:
            pct = (current - prev_close) / prev_close * 100.0

        company = _str_key("longName", "shortName", "displayName", default=sym)
        pe = _num("trailingPE", "forwardPE")

        payload = {
            "symbol": sym,
            "company_name": company,
            "current_price": current,
            "previous_close": prev_close,
            "open": _num("open", "regularMarketOpen"),
            "day_high": _num("dayHigh", "regularMarketDayHigh"),
            "day_low": _num("dayLow", "regularMarketDayLow"),
            "volume": _num("volume", "regularMarketVolume"),
            "market_cap": _num("marketCap"),
            "pe_ratio": pe,
            "fifty_two_week_high": _num("fiftyTwoWeekHigh", "52WeekHigh"),
            "fifty_two_week_low": _num("fiftyTwoWeekLow", "52WeekLow"),
            "percent_change": pct,
        }
        payload = _nan_to_null(payload)
        _cache_set(cache_key, payload)
        return payload
    except HTTPException:
        raise
    except Exception:
        return JSONResponse(
            status_code=404,
            content={"error": "Ticker not found"},
        )


@router.get("/history/{ticker}")
def get_history(
    ticker: str,
    period: str = Query("1mo", description="yfinance history period"),
    interval: str = Query("1d", description="yfinance bar interval"),
):
    """
    OHLCV history for charting; timestamps as Unix milliseconds.
    """
    if period not in VALID_PERIODS:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "Invalid period",
                "allowed": sorted(VALID_PERIODS),
            },
        )
    if interval not in VALID_INTERVALS:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "Invalid interval",
                "allowed": sorted(VALID_INTERVALS),
            },
        )

    sym = ticker.strip().upper()
    cache_key = f"history:{sym}:{period}:{interval}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached

    try:
        t = yf.Ticker(sym)
        hist = t.history(period=period, interval=interval, auto_adjust=False)
        if hist is None or hist.empty:
            return []

        out = []
        for idx, row in hist.iterrows():
            ts_ms = int(pd.Timestamp(idx).timestamp() * 1000)
            o = float(row["Open"]) if pd.notna(row.get("Open")) else None
            h = float(row["High"]) if pd.notna(row.get("High")) else None
            lo = float(row["Low"]) if pd.notna(row.get("Low")) else None
            c = float(row["Close"]) if pd.notna(row.get("Close")) else None
            v = float(row["Volume"]) if pd.notna(row.get("Volume")) else None
            out.append(
                {
                    "timestamp": ts_ms,
                    "open": o,
                    "high": h,
                    "low": lo,
                    "close": c,
                    "volume": v,
                }
            )

        out = _nan_to_null(out)
        _cache_set(cache_key, out)
        return out
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail={"error": str(exc)}) from exc


@router.get("/indicators/{ticker}")
def get_indicators(
    ticker: str,
    period: str = Query("6mo", description="yfinance history period for indicators"),
):
    """
    RSI, MACD, Bollinger Bands, SMA 20/50, EMA 20 aligned to history timestamps.
    """
    if period not in VALID_PERIODS:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "Invalid period",
                "allowed": sorted(VALID_PERIODS),
            },
        )

    sym = ticker.strip().upper()
    cache_key = f"indicators:{sym}:{period}"
    cached = _cache_get(cache_key)
    if cached is not None:
        return cached

    try:
        t = yf.Ticker(sym)
        hist = t.history(period=period, interval="1d", auto_adjust=False)
        if hist is None or hist.empty or "Close" not in hist.columns:
            return {"timestamps": [], "series": {}}

        close = hist["Close"].astype(float)

        rsi = _rsi(close, 14)
        macd_line, macd_signal, macd_hist = _macd(close)

        sma20 = close.rolling(window=20, min_periods=1).mean()
        std20 = close.rolling(window=20, min_periods=1).std()
        bb_upper = sma20 + 2.0 * std20
        bb_lower = sma20 - 2.0 * std20

        sma50 = close.rolling(window=50, min_periods=1).mean()
        ema20 = close.ewm(span=20, adjust=False).mean()

        timestamps = [int(pd.Timestamp(ix).timestamp() * 1000) for ix in hist.index]

        def series_vals(s: pd.Series) -> list:
            return [None if pd.isna(v) else float(v) for v in s.tolist()]

        series = {
            "rsi": series_vals(rsi),
            "macd": series_vals(macd_line),
            "macd_signal": series_vals(macd_signal),
            "macd_histogram": series_vals(macd_hist),
            "bb_upper": series_vals(bb_upper),
            "bb_middle": series_vals(sma20),
            "bb_lower": series_vals(bb_lower),
            "sma_20": series_vals(sma20),
            "sma_50": series_vals(sma50),
            "ema_20": series_vals(ema20),
        }

        payload = {"timestamps": timestamps, "series": series}
        payload = _nan_to_null(payload)
        _cache_set(cache_key, payload)
        return payload
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail={"error": str(exc)}) from exc
