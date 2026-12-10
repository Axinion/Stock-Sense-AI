from typing import Literal

import pandas as pd
from fastapi import APIRouter, Query
from models.features import indicators
from schemas import Quote
from services.market import market
from services.symbols import Symbol

router = APIRouter()


@router.get("/")
def root():
    return {"module": "stocks", "status": "ready"}


@router.get("/info/{ticker}")
def get_ticker_info(ticker: Symbol):
    info = market.profile(ticker)
    return {
        key: info.get(key)
        for key in ["sector", "industry", "country", "exchange", "status"]
    }


@router.get("/quote/{ticker}", response_model=Quote)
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


@router.get("/movers")
def movers(
    session: Literal["premarket", "regular"] = "premarket",
    min_price: float = Query(1, ge=0.01, le=10000),
    min_volume: int = Query(10000, ge=0, le=1000000000),
):
    from services.movers import get_movers

    return get_movers(session, min_price, min_volume)


@router.get("/movers/{ticker}/news")
def mover_news(ticker: Symbol, name: str = Query("", max_length=160)):
    from services.movers import company_news

    return company_news(ticker, name)
