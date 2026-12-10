"""A missing latest vendor bar must not erase valid history or hide older corruption."""

import numpy as np
import pandas as pd
import pytest
from config import settings
from services.market import MarketUnavailable, Provider, exclude_missing_latest_daily

NOW = pd.Timestamp("2026-12-10T01:00:00Z")


def frame():
    return pd.DataFrame(
        {
            "Open": [100, 101, 102],
            "High": [102, 103, 104],
            "Low": [99, 100, 101],
            "Close": [101, 102, np.nan],
            "Volume": [1000, 2000, 3000],
        },
        index=pd.date_range("2026-12-07", periods=3, tz="America/New_York"),
    )


def test_only_missing_latest_session_is_omitted():
    source = frame()
    kept, excluded = exclude_missing_latest_daily(source, NOW)
    assert excluded == "2026-12-09" and len(kept) == 2
    assert pd.isna(source.Close.iloc[-1]) and len(source) == 3
    for changed in [
        source.iloc[::-1],
        source.iloc[:2],
        source.set_axis(source.index - pd.Timedelta(days=7)),
    ]:
        kept, excluded = exclude_missing_latest_daily(changed, NOW)
        assert excluded is None and kept.equals(changed)
    source.iloc[-1, 3] = np.inf
    assert exclude_missing_latest_daily(source, NOW)[1] is None


def test_live_history_retains_provenance_and_rejects_older_corruption(monkeypatch):
    from services import market as module

    monkeypatch.setattr(settings, "demo", False)
    source = frame()
    original = module.exclude_missing_latest_daily
    monkeypatch.setattr(
        module, "exclude_missing_latest_daily", lambda d: original(d, NOW)
    )
    monkeypatch.setattr(
        module, "latest_completed_session", lambda: pd.Timestamp("2026-12-09")
    )

    class Ticker:
        def history(self, **kwargs):
            return source.copy()

    provider = Provider()
    monkeypatch.setattr(provider, "ticker", lambda symbol: Ticker())
    history = provider.history("AAPL")
    assert history.attrs["excluded_session"] == "2026-12-09"
    assert history.attrs["as_of"] == "2026-12-08" and history.attrs["stale"]
    assert "incomplete daily bar" in history.attrs["data_warning"]
    assert history.Close.iloc[-1] == 102 and len(history) == 2
    provider.cache.clear()
    source.iloc[0, 3] = np.nan
    with pytest.raises(MarketUnavailable, match="No valid completed bars"):
        provider.history("AAPL")
    provider.cache.clear()
    source = frame().iloc[-1:]
    with pytest.raises(MarketUnavailable, match="No valid completed bars"):
        provider.history("AAPL")
