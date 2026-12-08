import pandas as pd
from fastapi import APIRouter, Query
from models.features import indicators
from services.market import market
from services.symbols import Symbol

router = APIRouter()


@router.get("/")
def root():
    return {"module": "stocks", "status": "ready"}


@router.get("/info/{ticker}")
def get_ticker_info(ticker: Symbol):
    # Unknown fundamentals remain unknown rather than forcing an unbounded info request.
    return {
        "sector": None,
        "industry": None,
        "country": "US session calendar",
        "exchange": None,
    }


@router.get("/quote/{ticker}")
def get_quote(ticker: Symbol):
    return market.quote(ticker)


@router.get("/history/{ticker}")
def get_history(
    ticker: Symbol, period: str = Query("1mo"), interval: str = Query("1d")
):
    d = market.history(ticker, period, interval)
    return [
        {
            "timestamp": int(pd.Timestamp(ix).tz_localize("UTC").timestamp() * 1000)
            if ix.tz is None
            else int(ix.timestamp() * 1000),
            **dict(zip(["open", "high", "low", "close", "volume"], map(float, row))),
            **d.attrs,
        }
        for ix, row in d.iterrows()
    ]


@router.get("/indicators/{ticker}")
def get_indicators(ticker: Symbol, period: str = Query("6mo")):
    # Always initialize recursive indicators at the same anchored historical origin as ML.
    d = market.history(ticker, period=period, full=True)
    values = indicators(d)
    from services.market import PERIODS

    if period not in PERIODS:
        raise ValueError("Unsupported period")
    values = values.tail(PERIODS[period])
    return {
        "timestamps": [
            int(pd.Timestamp(ix).tz_localize("UTC").timestamp() * 1000)
            for ix in values.index
        ],
        "series": {
            name: [float(v) if pd.notna(v) else None for v in values[name]]
            for name in values
        },
        "as_of": d.index[-1].date().isoformat(),
        **d.attrs,
    }
