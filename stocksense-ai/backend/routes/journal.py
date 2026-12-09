"""Local single-user journal. All mutations replay the complete ledger in one transaction."""

import csv
import io
import sqlite3
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Header, HTTPException, Query
from fastapi.responses import Response
from persistence.database import get_db, ledger_rows, transaction, validate_ledger
from persistence.ledger import calculate_pnl, money, number
from pydantic import BaseModel, Field, field_validator
from runtime import settings
from schemas import CreatedTrade, Portfolio, Trade, TradeList
from services.market import MarketUnavailable, market
from services.symbols import Symbol

router = APIRouter()
Positive = Annotated[
    Decimal,
    Field(gt=0, le=1_000_000_000, max_digits=20, decimal_places=8, allow_inf_nan=False),
]
Fee = Annotated[
    Decimal,
    Field(ge=0, le=1_000_000, max_digits=20, decimal_places=8, allow_inf_nan=False),
]


def valid_date(value):
    parsed = date.fromisoformat(value)
    if parsed.isoformat() != value or parsed > datetime.now(timezone.utc).date():
        raise ValueError("Use YYYY-MM-DD, no future trades")
    return value


class TradeCreate(BaseModel):
    ticker: Symbol
    action: Literal["BUY", "SELL"]
    date: str
    quantity: Positive
    price_per_share: Positive
    fees: Fee = Decimal("0")
    notes: str = Field("", max_length=2000)

    _date = field_validator("date")(valid_date)


class TradeUpdate(BaseModel):
    quantity: Positive | None = None
    price_per_share: Positive | None = None
    fees: Fee | None = None
    notes: str | None = Field(None, max_length=2000)
    date: str | None = None

    @field_validator("date")
    @classmethod
    def check_date(cls, value):
        return valid_date(value) if value is not None else value


def serialize(row):
    out = dict(row)
    for key in ["quantity", "price_per_share", "fees", "total_cost"]:
        if key in out:
            out[key] = float(out[key])
    if "quantity" in out and "action" in out:
        notional = number(row["quantity"]) * number(row["price_per_share"])
        out["cash_flow"] = money(
            (-notional if row["action"] == "BUY" else notional)
            - number(row.get("fees", 0) if isinstance(row, dict) else row["fees"])
        )
    return out


def replay(conn):
    try:
        validate_ledger(conn)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from None


@router.get("/")
def root():
    return {
        "module": "journal",
        "status": "ready",
        "accounting": "long-only USD FIFO; fees included; not time-weighted returns",
    }


@router.post("/trades", response_model=CreatedTrade)
def create_trade(body: TradeCreate):
    now = datetime.now(timezone.utc).isoformat()
    with transaction() as conn:
        cursor = conn.execute(
            """INSERT INTO trades(ticker,action,date,quantity,price_per_share,total_cost,fees,notes,created_at,updated_at)
            VALUES(?,?,?,?,?,?,?,?,?,?)""",
            (
                body.ticker,
                body.action,
                body.date,
                str(body.quantity),
                str(body.price_per_share),
                money(body.quantity * body.price_per_share + body.fees),
                str(body.fees),
                body.notes,
                now,
                now,
            ),
        )
        replay(conn)
        row = conn.execute(
            "SELECT * FROM trades WHERE id=?", (cursor.lastrowid,)
        ).fetchone()
    return {"success": True, "trade": serialize(row)}


@router.get("/trades", response_model=TradeList)
def list_trades(
    ticker: Symbol | None = None,
    action: Literal["BUY", "SELL"] | None = None,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    clauses, params = [], []
    if ticker:
        clauses.append("ticker=?")
        params.append(ticker)
    if action:
        clauses.append("action=?")
        params.append(action)
    where = " WHERE " + " AND ".join(clauses) if clauses else ""
    with transaction() as conn:
        total = conn.execute("SELECT COUNT(*) FROM trades" + where, params).fetchone()[
            0
        ]
        rows = conn.execute(
            "SELECT * FROM trades"
            + where
            + " ORDER BY date DESC,id DESC LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()
    return {
        "trades": [serialize(r) for r in rows],
        "total": total,
        "limit": limit,
        "offset": offset,
    }


def backup():
    name = f"journal-backup-{uuid.uuid4().hex}.db"
    target = sqlite3.connect(settings.data_dir / name)
    source = get_db()
    try:
        source.backup(target)
    finally:
        source.close()
        target.close()
    return name


@router.delete("/trades/all")
def delete_all_trades(x_confirm_delete: str | None = Header(None)):
    if x_confirm_delete != "all trades":
        raise HTTPException(
            409, "Explicit X-Confirm-Delete: all trades required; export first"
        )
    # Backup using a separate committed snapshot before acquiring a write transaction.
    name = backup()
    with transaction() as conn:
        count = conn.execute("DELETE FROM trades").rowcount
    return {"success": True, "deleted": count, "backup": name}


@router.get("/export")
def export():
    with transaction() as conn:
        rows = ledger_rows(conn)
    stream = io.StringIO()
    fields = [
        "id",
        "ticker",
        "action",
        "date",
        "quantity",
        "price_per_share",
        "fees",
        "notes",
    ]
    writer = csv.DictWriter(stream, fields, extrasaction="ignore")
    writer.writeheader()
    for row in rows:
        for field in ["ticker", "action", "date", "notes"]:
            value = str(row.get(field, ""))
            if value.lstrip().startswith(("=", "+", "-", "@", "\t", "\r")):
                value = "'" + value
            row[field] = value
        writer.writerow(row)
    return Response(
        stream.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="trades.csv"'},
    )


@router.get("/trades/{trade_id}", response_model=Trade)
def get_trade(trade_id: int):
    with transaction() as conn:
        row = conn.execute("SELECT * FROM trades WHERE id=?", (trade_id,)).fetchone()
    if row is None:
        raise HTTPException(404, "Trade not found")
    return serialize(row)


@router.put("/trades/{trade_id}", response_model=Trade)
def update_trade(trade_id: int, body: TradeUpdate):
    patch = body.model_dump(exclude_unset=True)
    if not patch or any(v is None for v in patch.values()):
        raise HTTPException(400, "Provide non-null fields to update")
    with transaction() as conn:
        old = conn.execute("SELECT * FROM trades WHERE id=?", (trade_id,)).fetchone()
        if old is None:
            raise HTTPException(404, "Trade not found")
        row = dict(old) | patch
        total = money(
            number(row["quantity"]) * number(row["price_per_share"])
            + number(row["fees"])
        )
        conn.execute(
            "UPDATE trades SET quantity=?,price_per_share=?,fees=?,notes=?,date=?,total_cost=?,updated_at=? WHERE id=?",
            (
                str(row["quantity"]),
                str(row["price_per_share"]),
                str(row["fees"]),
                row["notes"],
                row["date"],
                total,
                datetime.now(timezone.utc).isoformat(),
                trade_id,
            ),
        )
        replay(conn)
        updated = conn.execute(
            "SELECT * FROM trades WHERE id=?", (trade_id,)
        ).fetchone()
    return serialize(updated)


@router.delete("/trades/{trade_id}")
def delete_trade(trade_id: int):
    with transaction() as conn:
        if not conn.execute("DELETE FROM trades WHERE id=?", (trade_id,)).rowcount:
            raise HTTPException(404, "Trade not found")
        replay(conn)
    return {"success": True, "deleted_id": trade_id}


def quote_or_none(ticker):
    try:
        return market.quote(ticker)
    except (MarketUnavailable, ValueError):
        return None


@router.get("/portfolio", response_model=Portfolio)
def get_portfolio():
    with transaction() as conn:
        rows = ledger_rows(conn)
    quotes = {
        ticker: quote_or_none(ticker) for ticker in sorted({r["ticker"] for r in rows})
    }
    try:
        positions = calculate_pnl(
            rows, {t: q["current_price"] if q else None for t, q in quotes.items()}
        )["positions"]
    except ValueError as exc:
        raise HTTPException(
            409, f"Legacy ledger requires correction/export: {exc}"
        ) from None
    opened = [p for p in positions if p["status"] == "open"]
    complete = all(p["current_value"] is not None for p in opened)
    invested = sum(p["total_invested"] for p in opened)
    unrealized = sum(p["unrealized_pnl"] for p in opened) if complete else None
    ranked = [p for p in opened if p["unrealized_pnl_pct"] is not None]
    summary = {
        "total_invested": round(invested, 2),
        "total_current_value": round(sum(p["current_value"] for p in opened), 2)
        if complete
        else None,
        "total_unrealized_pnl": round(unrealized, 2)
        if unrealized is not None
        else None,
        "total_realized_pnl": round(sum(p["realized_pnl"] for p in positions), 2),
        "overall_return_pct": round(unrealized / invested * 100, 2)
        if unrealized is not None and invested
        else None,
        "best_performer": max(ranked, key=lambda p: p["unrealized_pnl_pct"])["ticker"]
        if ranked
        else None,
        "worst_performer": min(ranked, key=lambda p: p["unrealized_pnl_pct"])["ticker"]
        if ranked
        else None,
        "valuation_complete": complete,
        "return_definition": "unrealized P&L / remaining FIFO basis; not TWR",
    }
    for p in positions:
        p["quote_as_of"] = quotes[p["ticker"]]["as_of"] if quotes[p["ticker"]] else None
    return {"positions": positions, "summary": summary, "simulated": settings.demo}


@router.get("/portfolio/history")
def get_portfolio_history():
    with transaction() as conn:
        rows = ledger_rows(conn)
    history = []
    bars = {}
    for ticker in {r["ticker"] for r in rows}:
        try:
            bars[ticker] = market.history(ticker, full=True, adjusted=False)
        except (MarketUnavailable, ValueError):
            bars[ticker] = None
    for day in sorted({r["date"] for r in rows}):
        subset = [r for r in rows if r["date"] <= day]
        prices = {}
        for t, frame in bars.items():
            prices[t] = (
                float(frame.loc[day].Close)
                if frame is not None and day in frame.index
                else None
            )
        try:
            positions = calculate_pnl(subset, prices)["positions"]
        except ValueError:
            raise HTTPException(
                409, "Legacy ledger requires correction/export"
            ) from None
        complete = all(p["current_value"] is not None for p in positions)
        history.append(
            {
                "date": day,
                "value": round(sum(p["current_value"] for p in positions), 2)
                if complete
                else None,
                "invested": round(sum(p["total_invested"] for p in positions), 2),
                "valuation_complete": complete,
            }
        )
    return {
        "history": history,
        "start_value": history[0]["value"] if history else 0,
        "end_value": history[-1]["value"] if history else 0,
        "definition": "trade-date position market value, not performance/TWR",
        "simulated": settings.demo,
    }


@router.get("/stats")
def get_stats():
    from collections import Counter

    with transaction() as conn:
        rows = ledger_rows(conn)
    counts = Counter(r["ticker"] for r in rows)
    total = sum(number(r["quantity"]) * number(r["price_per_share"]) for r in rows)
    return {
        "total_trades": len(rows),
        "total_buy_trades": sum(r["action"] == "BUY" for r in rows),
        "total_sell_trades": sum(r["action"] == "SELL" for r in rows),
        "unique_tickers": len(counts),
        "most_traded": counts.most_common(1)[0][0] if counts else None,
        "total_volume_traded": float(total),
        "avg_trade_size": float(total / len(rows)) if rows else 0,
        "first_trade_date": rows[0]["date"] if rows else None,
        "last_trade_date": rows[-1]["date"] if rows else None,
        "db_size_bytes": (settings.data_dir / "journal.db").stat().st_size,
    }


@router.get("/watchlist/prices")
def watchlist_prices():
    result = []
    for ticker in get_watchlist():
        q = quote_or_none(ticker)
        result.append(
            {
                "ticker": ticker,
                "price": q["current_price"] if q else None,
                "change_pct": q["percent_change"] if q else None,
                "previous_close": q["previous_close"] if q else None,
                "direction": "up"
                if q and (q["percent_change"] or 0) > 0
                else "down"
                if q and (q["percent_change"] or 0) < 0
                else "flat",
                "as_of": q["as_of"] if q else None,
                "simulated": settings.demo,
            }
        )
    return result


@router.get("/watchlist")
def get_watchlist():
    with transaction() as conn:
        return [
            row[0]
            for row in conn.execute("SELECT ticker FROM watchlist ORDER BY ticker")
        ]


@router.delete("/watchlist/all")
def clear_watchlist_all(x_confirm_delete: str | None = Header(None)):
    if x_confirm_delete != "all watchlist":
        raise HTTPException(409, "Explicit X-Confirm-Delete: all watchlist required")
    with transaction() as conn:
        conn.execute("DELETE FROM watchlist")
    return {"success": True, "watchlist": []}


@router.post("/watchlist/{ticker}")
def add_watchlist_ticker(ticker: Symbol):
    with transaction() as conn:
        if conn.execute("SELECT COUNT(*) FROM watchlist").fetchone()[0] >= 100:
            raise HTTPException(409, "Watchlist capacity is 100 symbols")
        inserted = conn.execute(
            "INSERT OR IGNORE INTO watchlist VALUES (?)", (ticker,)
        ).rowcount
    return {
        "success": bool(inserted),
        "message": "Added" if inserted else "Already in watchlist",
        "watchlist": get_watchlist(),
    }


@router.delete("/watchlist/{ticker}")
def remove_watchlist_ticker(ticker: Symbol):
    with transaction() as conn:
        deleted = conn.execute(
            "DELETE FROM watchlist WHERE ticker=?", (ticker,)
        ).rowcount
    return {"success": bool(deleted), "watchlist": get_watchlist()}
