from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Query
from services.opportunities import get_opportunities, price_reaction
from services.symbols import Symbol

router = APIRouter()


@router.get("")
def opportunities(
    hours: int = Query(48, ge=24, le=72),
    source: Literal["auto", "alphai", "yahoo"] = "auto",
):
    return get_opportunities(hours, source)


@router.get("/{ticker}/reaction")
def reaction(ticker: Symbol, published_at: datetime = Query()):
    return price_reaction(ticker, published_at)
