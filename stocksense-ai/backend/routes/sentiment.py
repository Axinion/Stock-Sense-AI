from fastapi import APIRouter, Query
from schemas import SentimentAggregate
from services.news import get_aggregate as aggregate
from services.symbols import Symbol

router = APIRouter()


@router.get("/")
def root():
    return {"module": "sentiment", "status": "ready"}


@router.get("/news/{ticker}")
def get_news(ticker: Symbol, count: int = Query(10, ge=1, le=20)):
    return aggregate(ticker, count)["articles"]


@router.get("/aggregate/{ticker}", response_model=SentimentAggregate)
def get_aggregate(ticker: Symbol, count: int = Query(10, ge=1, le=20)):
    return aggregate(ticker, count)
