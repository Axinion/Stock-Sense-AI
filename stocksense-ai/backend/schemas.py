"""Core response contracts. Extra provenance fields remain backward-compatible."""

from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, model_validator
from services.evidence import Evidence
from services.symbols import Symbol


class Contract(BaseModel):
    model_config = ConfigDict(extra="allow")


class Quote(Contract):
    symbol: Symbol
    current_price: FiniteFloat = Field(gt=0)
    previous_close: FiniteFloat | None
    percent_change: FiniteFloat | None
    as_of: date
    currency: Literal["USD"]
    source: str
    simulated: bool
    stale: bool


class Probabilities(Contract):
    down: FiniteFloat = Field(ge=0, le=1)
    sideways: FiniteFloat = Field(ge=0, le=1)
    up: FiniteFloat = Field(ge=0, le=1)

    @model_validator(mode="after")
    def normalized(self):
        if abs(self.down + self.sideways + self.up - 1) > 1e-6:
            raise ValueError("Probabilities must sum to one")
        return self


class Prediction(Contract):
    ticker: Symbol
    prediction: Literal["DOWN", "SIDEWAYS", "UP"]
    confidence: FiniteFloat = Field(ge=0, le=1)
    probabilities: Probabilities
    forecast_origin: date
    target_session: date
    horizon_sessions: Literal[1]
    threshold: FiniteFloat = Field(gt=0, lt=1)
    model_version: str
    status: str
    calibration: str
    model_accuracy: FiniteFloat | None
    baseline_accuracy: FiniteFloat | None
    expires_at: str
    simulated: bool
    stale: bool


class SentimentAggregate(Contract):
    ticker: Symbol
    status: Literal["available", "partial", "unavailable"]
    overall_label: str
    weighted_score: FiniteFloat | None
    bullish_pct: FiniteFloat | None
    bearish_pct: FiniteFloat | None
    neutral_pct: FiniteFloat | None
    article_count: int = Field(ge=0)
    scored_count: int = Field(ge=0)
    failed_count: int = Field(ge=0)
    coverage: FiniteFloat = Field(ge=0, le=1)
    articles: list[dict[str, Any]]
    simulated: bool
    retrieved_at: str


class ChatCompletion(Contract):
    response: str
    source: Literal["demo", "ollama", "groq"]
    ticker: Symbol
    evidence: list[Evidence]
    verification: dict[str, Any]
    simulated: bool


class Trade(Contract):
    id: int
    ticker: Symbol
    action: Literal["BUY", "SELL"]
    date: date
    quantity: FiniteFloat = Field(gt=0)
    price_per_share: FiniteFloat = Field(gt=0)
    fees: FiniteFloat = Field(ge=0)
    notes: str
    total_cost: FiniteFloat
    cash_flow: FiniteFloat


class CreatedTrade(Contract):
    success: bool
    trade: Trade


class TradeList(Contract):
    trades: list[Trade]
    total: int
    limit: int
    offset: int


class Position(Contract):
    ticker: Symbol
    status: Literal["open", "closed"]
    net_quantity: FiniteFloat = Field(ge=0)
    avg_cost_basis: FiniteFloat
    total_invested: FiniteFloat
    current_price: FiniteFloat | None
    current_value: FiniteFloat | None
    realized_pnl: FiniteFloat
    unrealized_pnl: FiniteFloat | None
    unrealized_pnl_pct: FiniteFloat | None
    total_pnl: FiniteFloat | None


class Portfolio(Contract):
    positions: list[Position]
    summary: dict[str, Any]
    simulated: bool
