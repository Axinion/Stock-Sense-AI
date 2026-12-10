"""Market boundary. No live fallback in demo; no stale-if-error."""

from __future__ import annotations

import hashlib
import random
import time
from collections import Counter
from datetime import datetime, timezone
from typing import Protocol

import exchange_calendars as xcals
import numpy as np
import pandas as pd
from runtime import settings

from services.cache import TTLCache
from services.symbols import canonical_symbol

FIELDS = ["Open", "High", "Low", "Close", "Volume"]
PERIODS = {
    "1d": 1,
    "5d": 5,
    "1mo": 23,
    "3mo": 66,
    "6mo": 132,
    "1y": 252,
    "2y": 504,
    "5y": 1260,
}
INTERVALS = {"1m", "5m", "15m", "30m", "1h", "1d", "1wk", "1mo"}
CALENDAR = xcals.get_calendar("XNYS", start="2010-01-01", end="2030-12-31")


class MarketUnavailable(RuntimeError):
    pass


def sessions(start, end) -> pd.DatetimeIndex:
    return CALENDAR.sessions_in_range(
        pd.Timestamp(start).date().isoformat(), pd.Timestamp(end).date().isoformat()
    )


def normalize(
    frame: pd.DataFrame, symbol: str | None = None, daily: bool = True
) -> pd.DataFrame:
    d = frame.copy()
    if isinstance(d.columns, pd.MultiIndex):
        levels = [
            i
            for i in range(d.columns.nlevels)
            if set(FIELDS).issubset(set(d.columns.get_level_values(i)))
        ]
        if len(levels) != 1 or d.columns.nlevels != 2:
            raise ValueError("Ambiguous provider columns")
        field_level = levels[0]
        symbols = set(d.columns.get_level_values(1 - field_level))
        if len(symbols) != 1 or (symbol is not None and symbol not in symbols):
            raise ValueError("Ambiguous ticker frame")
        d.columns = d.columns.get_level_values(field_level)
    if not set(FIELDS).issubset(d.columns) or d.columns.duplicated().any() or d.empty:
        raise ValueError("Empty, duplicate or missing OHLCV columns")
    d = d[FIELDS].astype("float64")
    index = pd.DatetimeIndex(pd.to_datetime(d.index))
    if daily:
        index = index.tz_localize(None).normalize()
    else:
        index = index.tz_localize("America/New_York") if index.tz is None else index
        index = index.tz_convert("UTC")
    if index.hasnans or index.duplicated().any():
        raise ValueError("Duplicate or invalid timestamps")
    d.index = index
    d = d.sort_index()
    if (
        not np.isfinite(d.to_numpy()).all()
        or (d[FIELDS[:4]] <= 0).any().any()
        or (d.Volume < 0).any()
    ):
        raise ValueError("Nonfinite or invalid OHLCV")
    if (
        (d.High < d[["Open", "Close", "Low"]].max(axis=1))
        | (d.Low > d[["Open", "Close", "High"]].min(axis=1))
    ).any():
        raise ValueError("Invalid OHLC relationships")
    if daily and not d.index.isin(sessions(d.index.min(), d.index.max())).all():
        raise ValueError("Non-XNYS session; US session calendars only")
    return d


def exclude_missing_latest_daily(frame, now=None):
    """Omit one unfinished vendor row; never repair prices or remove historical gaps."""
    if not isinstance(frame, pd.DataFrame) or frame.empty:
        return frame, None
    if isinstance(frame.columns, pd.MultiIndex) or not set(FIELDS).issubset(
        frame.columns
    ):
        return frame, None
    index = pd.DatetimeIndex(pd.to_datetime(frame.index))
    dates = index.tz_localize(None).normalize()
    if dates.hasnans or dates.duplicated().any() or not dates.is_monotonic_increasing:
        return frame, None
    now = pd.Timestamp.now(tz="UTC") if now is None else now
    latest = CALENDAR.date_to_session(
        now.tz_convert("America/New_York").date(), direction="previous"
    )
    if dates[-1] != latest or not frame[FIELDS].iloc[-1].isna().any():
        return frame, None
    return frame.iloc[:-1].copy(), str(dates[-1].date())


def completed_daily(d: pd.DataFrame, now: pd.Timestamp | None = None) -> pd.DataFrame:
    now = pd.Timestamp.now(tz="UTC") if now is None else now
    return d.loc[[CALENDAR.session_close(ix) <= now for ix in d.index]].copy()


def latest_completed_session(now=None):
    now = pd.Timestamp.now(tz="UTC") if now is None else now
    candidate = CALENDAR.date_to_session(
        now.tz_convert("America/New_York").date(), direction="previous"
    )
    if CALENDAR.session_close(candidate) > now:
        candidate = CALENDAR.previous_session(candidate)
    return candidate


def next_session(value) -> pd.Timestamp:
    return CALENDAR.next_session(pd.Timestamp(value).tz_localize(None).normalize())


def synthetic(symbol: str, end: str = "2026-12-07") -> pd.DataFrame:
    """Fixed seed/date synthetic fixture v1. Does not establish predictive edge."""
    seed = int(hashlib.sha256(symbol.encode()).hexdigest()[:8], 16)
    rng = np.random.default_rng(seed)
    index = sessions("2020-01-02", end)
    close = 100 * np.exp(np.cumsum(rng.normal(0.0002, 0.014, len(index))))
    open_ = close * np.exp(rng.normal(0, 0.003, len(index)))
    return pd.DataFrame(
        {
            "Open": open_,
            "High": np.maximum(open_, close) * 1.006,
            "Low": np.minimum(open_, close) * 0.994,
            "Close": close,
            "Volume": rng.integers(100000, 1000000, len(index)).astype(float),
        },
        index=index,
    )


class MarketProvider(Protocol):
    def history(
        self,
        symbol: str,
        period: str = "6mo",
        interval: str = "1d",
        *,
        full: bool = False,
        adjusted: bool = True,
    ) -> pd.DataFrame: ...
    def quote(self, symbol: str) -> dict: ...


class Provider:
    def ticker(self, symbol):
        import yfinance as yf
        from curl_cffi.requests import Session

        timeout = settings.provider_timeout

        class BoundedSession(Session):
            def request(self, method, url, **kwargs):
                value = kwargs.get("timeout", timeout)
                kwargs["timeout"] = (
                    tuple(min(float(v), timeout) for v in value)
                    if isinstance(value, tuple)
                    else min(float(value or timeout), timeout)
                )
                return super().request(method, url, **kwargs)

        if not hasattr(self, "session"):
            self.session = BoundedSession(impersonate="chrome")
        yf.set_tz_cache_location(str(settings.data_dir / "yfinance-cache"))
        return yf.Ticker(symbol, session=self.session)

    def profile(self, symbol):
        symbol = canonical_symbol(symbol)
        with self.cache.lock:
            hit = self.cache.get(f"profile:{symbol}:{settings.demo}")
            if hit is not None:
                return hit
            if settings.demo:
                result = {"longName": symbol, "currency": "USD", "status": "synthetic"}
            else:
                try:
                    result = self.ticker(symbol).info or {}
                    result["status"] = "available"
                except Exception:
                    result = {"status": "unavailable"}
            self.cache.set(f"profile:{symbol}:{settings.demo}", result)
            return result

    def close(self):
        if hasattr(self, "session"):
            self.session.close()
            del self.session

    def __init__(self):
        self.cache = TTLCache(settings.cache_size, settings.cache_ttl)
        self.stats = Counter()

    @property
    def source(self):
        return (
            "synthetic-v1"
            if settings.demo
            else "Yahoo Finance via yfinance (delayed/vendor snapshot)"
        )

    def history(
        self,
        symbol: str,
        period: str = "6mo",
        interval: str = "1d",
        *,
        full: bool = False,
        adjusted: bool = True,
    ) -> pd.DataFrame:
        symbol = canonical_symbol(symbol)
        if period not in PERIODS or interval not in INTERVALS:
            raise ValueError("Unsupported period/interval")
        if "." in symbol or (
            symbol.startswith("^") and symbol not in {"^GSPC", "^DJI", "^IXIC"}
        ):
            raise ValueError(
                "Only US symbols and ^GSPC/^DJI/^IXIC indices are supported by the USD/XNYS provider"
            )
        key = f"{symbol}:{period}:{interval}:{full}:{adjusted}:{settings.demo}"
        with self.cache.lock:
            cached = self.cache.get(key)
            if cached is not None:
                return cached.copy()
            started = time.perf_counter()
            self.stats["fetches"] += 1
            if settings.demo:
                d = synthetic(symbol)
                if interval not in {"1d", "1wk", "1mo"}:
                    raise ValueError("Demo supports daily/weekly/monthly charts only")
            else:
                d = None
                for attempt in range(2):
                    try:
                        options = (
                            {"start": "2015-01-02"} if full else {"period": period}
                        )
                        d = self.ticker(symbol).history(
                            **options,
                            interval="1d" if interval in {"1wk", "1mo"} else interval,
                            auto_adjust=adjusted,
                            timeout=settings.provider_timeout,
                            raise_errors=True,
                        )
                        break
                    except Exception as exc:
                        self.stats["upstream_errors"] += 1
                        if (
                            "RateLimit" not in type(exc).__name__
                            and "Timeout" not in type(exc).__name__
                        ):
                            raise MarketUnavailable(
                                "Market provider unavailable or symbol unsupported"
                            ) from None
                        if attempt:
                            raise MarketUnavailable(
                                "Market provider timeout/rate limit"
                            ) from None
                        time.sleep(0.1 + random.random() * 0.1)
            daily = interval in {"1d", "1wk", "1mo"}
            excluded_session = None
            try:
                if daily and not settings.demo:
                    d, excluded_session = exclude_missing_latest_daily(d)
                d = normalize(d, symbol, daily=daily)
                if daily:
                    d = completed_daily(d)
                if d.empty:
                    raise ValueError("No completed bars")
            except (ValueError, TypeError, AttributeError):
                raise MarketUnavailable("No valid completed bars") from None
            if not full and daily:
                d = d.tail(PERIODS[period])
            as_of = d.index[-1]
            if interval in {"1wk", "1mo"}:
                d["_session"] = d.index
                d = (
                    d.resample("W-FRI" if interval == "1wk" else "ME")
                    .agg(
                        {
                            "Open": "first",
                            "High": "max",
                            "Low": "min",
                            "Close": "last",
                            "Volume": "sum",
                            "_session": "last",
                        }
                    )
                    .dropna()
                    .set_index("_session")
                )
            d.attrs.update(
                excluded_session=excluded_session,
                data_warning=(
                    f"Provider returned an incomplete daily bar for {excluded_session}; "
                    "that session is omitted. Prices and indicators use earlier valid completed bars."
                )
                if excluded_session
                else None,
                source=self.source,
                simulated=settings.demo,
                retrieved_at=datetime.now(timezone.utc).isoformat(),
                adjustment="split/dividend adjusted vendor snapshot"
                if adjusted
                else "unadjusted accounting prices",
                currency="USD",
                timezone="America/New_York",
                as_of=str(as_of.date()) if daily else as_of.isoformat(),
                stale=(
                    not settings.demo
                    and as_of.normalize().tz_localize(None) < latest_completed_session()
                )
                if daily
                else False,
                aggregation="period-to-date from completed daily bars"
                if interval in {"1wk", "1mo"}
                else None,
            )
            self.stats["successful_fetch_seconds_total"] += (
                time.perf_counter() - started
            )
            self.cache.set(key, d.copy())
            return d

    def quote(self, symbol: str) -> dict:
        symbol = canonical_symbol(symbol)
        d = self.history(symbol, period="1y", adjusted=False)
        last = d.iloc[-1]
        info = self.profile(symbol)
        if info.get("currency") not in {None, "USD"}:
            raise MarketUnavailable("Only USD valuation is supported")
        previous = float(d.Close.iloc[-2]) if len(d) > 1 else None

        def optional_number(key):
            try:
                value = float(info[key])
                return value if np.isfinite(value) else None
            except (KeyError, ValueError, TypeError):
                return None

        return {
            "symbol": symbol,
            "company_name": info.get("longName") or info.get("shortName") or symbol,
            "current_price": float(last.Close),
            "previous_close": previous,
            "open": float(last.Open),
            "day_high": float(last.High),
            "day_low": float(last.Low),
            "volume": float(last.Volume),
            "market_cap": optional_number("marketCap"),
            "pe_ratio": optional_number("trailingPE"),
            "fifty_two_week_high": float(d.High.max()),
            "fifty_two_week_low": float(d.Low.min()),
            "percent_change": (float(last.Close) / previous - 1) * 100
            if previous
            else None,
            "as_of": d.index[-1].date().isoformat(),
            "price_basis": "unadjusted completed daily close",
            **d.attrs,
        }


market = Provider()
