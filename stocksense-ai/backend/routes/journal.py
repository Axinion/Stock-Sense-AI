"""
Journal: watchlist (JSON) + trade journal (SQLite) + portfolio FIFO P&L.
"""

from __future__ import annotations

import asyncio
import json
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import aiofiles
import yfinance as yf
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field, field_validator

router = APIRouter()

# --- Paths ---
_BASE = Path(__file__).resolve().parent.parent
WATCHLIST_PATH = _BASE / "data" / "watchlist.json"
DB_PATH = _BASE / "data" / "journal.db"

# --- Price cache (5 min) for portfolio ---
_PRICE_CACHE: dict[str, tuple[float, float]] = {}
_PRICE_TTL = 300.0
_PORTFOLIO_HISTORY_CACHE: dict[str, tuple[dict[str, Any], float]] = {}
_PORTFOLIO_HISTORY_TTL = 3600.0
_HIST_CLOSE_CACHE: dict[str, tuple[float, float]] = {}
_HIST_CLOSE_TTL = 3600.0


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = get_db()
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS trades (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          ticker TEXT NOT NULL,
          action TEXT NOT NULL CHECK(action IN ('BUY','SELL')),
          date TEXT NOT NULL,
          quantity REAL NOT NULL CHECK(quantity > 0),
          price_per_share REAL NOT NULL CHECK(price_per_share > 0),
          total_cost REAL NOT NULL,
          notes TEXT DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    conn.close()
    print("✅ Trade journal database initialized")


init_db()


# --- Pydantic ---
class TradeCreate(BaseModel):
    ticker: str
    action: str
    date: str
    quantity: float = Field(gt=0)
    price_per_share: float = Field(gt=0)
    notes: str = ""

    @field_validator("ticker")
    @classmethod
    def uppercase_ticker(cls, v: str) -> str:
        return v.strip().upper()

    @field_validator("action")
    @classmethod
    def validate_action(cls, v: str) -> str:
        u = v.strip().upper()
        if u not in ("BUY", "SELL"):
            raise ValueError("action must be BUY or SELL")
        return u


class TradeUpdate(BaseModel):
    quantity: float | None = Field(default=None, gt=0)
    price_per_share: float | None = Field(default=None, gt=0)
    notes: str | None = None
    date: str | None = None


# --- Watchlist (existing) ---
async def _read_watchlist() -> list[str]:
    if not WATCHLIST_PATH.exists():
        return []
    try:
        async with aiofiles.open(WATCHLIST_PATH, mode="r", encoding="utf-8") as f:
            raw = await f.read()
        if not raw.strip():
            return []
        data = json.loads(raw)
        if isinstance(data, list):
            return [str(x).strip().upper() for x in data if str(x).strip()]
        return []
    except json.JSONDecodeError:
        return []


async def _write_watchlist(items: list[str]) -> None:
    WATCHLIST_PATH.parent.mkdir(parents=True, exist_ok=True)
    unique_sorted = sorted({str(x).strip().upper() for x in items if str(x).strip()})
    async with aiofiles.open(WATCHLIST_PATH, mode="w", encoding="utf-8") as f:
        await f.write(json.dumps(unique_sorted, indent=2))


def _price_card_sync(ticker: str) -> dict:
    sym = ticker.strip().upper()
    try:
        t = yf.Ticker(sym)
        info = t.info or {}
        current = info.get("currentPrice") or info.get("regularMarketPrice")
        prev = info.get("previousClose") or info.get("regularMarketPreviousClose")
        if current is None:
            hist = t.history(period="5d", interval="1d")
            if hist is not None and not hist.empty and "Close" in hist.columns:
                current = float(hist["Close"].iloc[-1])
            else:
                return {
                    "ticker": sym,
                    "price": None,
                    "change_pct": None,
                    "previous_close": None,
                    "direction": "flat",
                }
        current = float(current)
        prev_f = float(prev) if prev is not None else current
        change_pct = ((current - prev_f) / prev_f * 100.0) if prev_f else 0.0
        if change_pct > 0.1:
            direction = "up"
        elif change_pct < -0.1:
            direction = "down"
        else:
            direction = "flat"
        return {
            "ticker": sym,
            "price": round(current, 4),
            "change_pct": round(change_pct, 4),
            "previous_close": round(prev_f, 4),
            "direction": direction,
        }
    except Exception:
        return {
            "ticker": sym,
            "price": None,
            "change_pct": None,
            "previous_close": None,
            "direction": "flat",
        }


def trade_row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    d = dict(row)
    d["total_cost"] = round(float(d["quantity"]) * float(d["price_per_share"]), 2)
    return d


def _fetch_price_sync_raw(ticker: str) -> float | None:
    sym = ticker.strip().upper()
    try:
        t = yf.Ticker(sym)
        info = t.info or {}
        current = info.get("currentPrice") or info.get("regularMarketPrice")
        if current is None:
            hist = t.history(period="5d", interval="1d")
            if hist is not None and not hist.empty and "Close" in hist.columns:
                current = float(hist["Close"].iloc[-1])
            else:
                return None
        return float(current)
    except Exception:
        return None


def get_current_price_sync(ticker: str) -> float | None:
    """Cached yfinance price; returns None on failure."""
    sym = ticker.strip().upper()
    now = time.time()
    hit = _PRICE_CACHE.get(sym)
    if hit is not None:
        price, exp = hit
        if now < exp:
            return price
    p = _fetch_price_sync_raw(sym)
    if p is not None:
        _PRICE_CACHE[sym] = (p, now + _PRICE_TTL)
    return p


async def get_current_price(ticker: str) -> float | None:
    return await asyncio.to_thread(get_current_price_sync, ticker)


def _invalidate_portfolio_history_cache() -> None:
    _PORTFOLIO_HISTORY_CACHE.clear()


def _fetch_historical_close_sync(ticker: str, iso_date: str) -> float | None:
    sym = ticker.strip().upper()
    cache_key = f"{sym}:{iso_date}"
    now = time.time()
    hit = _HIST_CLOSE_CACHE.get(cache_key)
    if hit is not None:
        px, exp = hit
        if now < exp:
            return px

    try:
        dt = datetime.fromisoformat(iso_date).date()
        start = dt.isoformat()
        end = (dt.fromordinal(dt.toordinal() + 1)).isoformat()
        t = yf.Ticker(sym)
        hist = t.history(start=start, end=end, interval="1d")
        if hist is None or hist.empty or "Close" not in hist.columns:
            return None
        px = float(hist["Close"].iloc[-1])
        _HIST_CLOSE_CACHE[cache_key] = (px, now + _HIST_CLOSE_TTL)
        return px
    except Exception:
        return None


async def get_historical_close(ticker: str, iso_date: str) -> float | None:
    return await asyncio.to_thread(_fetch_historical_close_sync, ticker, iso_date)


def _quick_ticker_ok(ticker: str) -> bool:
    return get_current_price_sync(ticker) is not None


def calculate_pnl(
    trades: list[dict[str, Any]],
    current_prices: dict[str, float | None],
) -> dict[str, Any]:
    """
    Build per-ticker FIFO metrics from chronological trade dicts.
    current_prices: ticker -> price or None.
    """
    by_ticker: dict[str, list[dict[str, Any]]] = {}
    for tr in trades:
        sym = str(tr["ticker"]).upper()
        by_ticker.setdefault(sym, []).append(tr)

    positions: list[dict[str, Any]] = []

    for sym, tlist in by_ticker.items():
        tlist = sorted(tlist, key=lambda x: (x["date"], x.get("id", 0)))
        lots: list[list[float]] = []  # [qty, price]
        realized = 0.0

        for tr in tlist:
            action = str(tr["action"]).upper()
            qty = float(tr["quantity"])
            price = float(tr["price_per_share"])
            if action == "BUY":
                lots.append([qty, price])
            else:
                available = sum(l[0] for l in lots)
                to_match = min(qty, available)
                rem_sell = to_match
                sell_px = price
                while rem_sell > 1e-9 and lots:
                    lot_qty, lot_px = lots[0][0], lots[0][1]
                    take = min(lot_qty, rem_sell)
                    realized += (sell_px - lot_px) * take
                    lots[0][0] -= take
                    rem_sell -= take
                    if lots[0][0] <= 1e-9:
                        lots.pop(0)
                # Oversell / naked SELL: shares sold without matching lots (spec)
                excess = qty - to_match
                if excess > 1e-9:
                    realized -= sell_px * excess

        net_qty = sum(l[0] for l in lots)
        cost_basis = sum(l[0] * l[1] for l in lots)
        avg_cost = (cost_basis / net_qty) if net_qty > 1e-9 else 0.0
        cp = current_prices.get(sym)
        cur_px = float(cp) if cp is not None else None
        cur_val = (net_qty * cur_px) if cur_px is not None and net_qty > 1e-9 else None
        invested = round(cost_basis, 2) if net_qty > 1e-9 else 0.0
        unreal = (
            (cur_val - invested)
            if cur_val is not None and net_qty > 1e-9
            else 0.0
        )
        unreal_pct = (
            (unreal / invested * 100.0) if invested > 1e-9 and cur_val is not None else 0.0
        )

        status = "open" if net_qty > 1e-9 else "closed"
        positions.append(
            {
                "ticker": sym,
                "status": status,
                "net_quantity": round(net_qty, 6) if net_qty > 1e-9 else 0.0,
                "avg_cost_basis": round(avg_cost, 2) if net_qty > 1e-9 else 0.0,
                "total_invested": invested,
                "current_price": round(cur_px, 2) if cur_px is not None else None,
                "current_value": round(cur_val, 2) if cur_val is not None else None,
                "unrealized_pnl": round(unreal, 2),
                "unrealized_pnl_pct": round(unreal_pct, 2),
                "realized_pnl": round(realized, 2),
                "total_pnl": round(unreal + realized, 2),
            }
        )

    return {"positions": positions}


# --- Routes: journal root + watchlist ---
@router.get("/")
def root():
    return {"module": "journal", "status": "ready"}


@router.post("/trades")
async def create_trade(body: TradeCreate):
    ticker_ok = await asyncio.to_thread(_quick_ticker_ok, body.ticker)
    warning = (
        None
        if ticker_ok
        else "Could not verify ticker with market data; trade saved anyway."
    )

    total_cost = round(body.quantity * body.price_per_share, 2)
    now = datetime.now(timezone.utc).isoformat()
    conn = get_db()
    try:
        cur = conn.execute(
            """
            INSERT INTO trades (ticker, action, date, quantity, price_per_share, total_cost, notes, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                body.ticker,
                body.action,
                body.date,
                body.quantity,
                body.price_per_share,
                total_cost,
                body.notes or "",
                now,
                now,
            ),
        )
        tid = cur.lastrowid
        conn.commit()
        _invalidate_portfolio_history_cache()
        row = conn.execute("SELECT * FROM trades WHERE id = ?", (tid,)).fetchone()
    finally:
        conn.close()
    if not row:
        raise HTTPException(status_code=500, detail="Insert failed")
    out: dict[str, Any] = {"success": True, "trade": trade_row_to_dict(row)}
    if warning:
        out["warning"] = warning
    return out


@router.delete("/trades/all")
def delete_all_trades():
    conn = get_db()
    try:
        cur = conn.execute("DELETE FROM trades")
        deleted = cur.rowcount if cur.rowcount is not None else 0
        conn.commit()
        _invalidate_portfolio_history_cache()
    finally:
        conn.close()
    return {"success": True, "deleted": deleted}


@router.get("/trades")
def list_trades(
    ticker: str | None = None,
    action: str | None = None,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
):
    conn = get_db()
    try:
        where: list[str] = []
        params: list[Any] = []
        if ticker:
            where.append("ticker = ?")
            params.append(ticker.strip().upper())
        if action:
            au = action.strip().upper()
            if au not in ("BUY", "SELL"):
                raise HTTPException(status_code=400, detail="action must be BUY or SELL")
            where.append("action = ?")
            params.append(au)
        wh = (" WHERE " + " AND ".join(where)) if where else ""
        count_row = conn.execute(
            f"SELECT COUNT(*) AS c FROM trades{wh}", params
        ).fetchone()
        total = int(count_row["c"]) if count_row else 0
        rows = conn.execute(
            f"SELECT * FROM trades{wh} ORDER BY date DESC, id DESC LIMIT ? OFFSET ?",
            [*params, limit, offset],
        ).fetchall()
    finally:
        conn.close()
    trades = [trade_row_to_dict(r) for r in rows]
    return {
        "trades": trades,
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get("/trades/{trade_id}")
def get_trade(trade_id: int):
    conn = get_db()
    try:
        row = conn.execute("SELECT * FROM trades WHERE id = ?", (trade_id,)).fetchone()
    finally:
        conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Trade not found")
    return trade_row_to_dict(row)


@router.put("/trades/{trade_id}")
def update_trade(trade_id: int, body: TradeUpdate):
    patch = body.model_dump(exclude_unset=True)
    if not patch:
        raise HTTPException(status_code=400, detail="No fields to update")
    conn = get_db()
    try:
        row = conn.execute("SELECT * FROM trades WHERE id = ?", (trade_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Trade not found")
        d = dict(row)
        qty = float(d["quantity"])
        pps = float(d["price_per_share"])
        notes = d["notes"]
        date = d["date"]
        if "quantity" in patch:
            qty = float(patch["quantity"])
        if "price_per_share" in patch:
            pps = float(patch["price_per_share"])
        if "notes" in patch:
            notes = patch["notes"] if patch["notes"] is not None else ""
        if "date" in patch:
            date = patch["date"]
        total_cost = round(qty * pps, 2)
        now = datetime.now(timezone.utc).isoformat()
        conn.execute(
            """
            UPDATE trades SET quantity = ?, price_per_share = ?, total_cost = ?, notes = ?, date = ?, updated_at = ?
            WHERE id = ?
            """,
            (qty, pps, total_cost, notes, date, now, trade_id),
        )
        conn.commit()
        _invalidate_portfolio_history_cache()
        row2 = conn.execute("SELECT * FROM trades WHERE id = ?", (trade_id,)).fetchone()
    finally:
        conn.close()
    return trade_row_to_dict(row2)


@router.delete("/trades/{trade_id}")
def delete_trade(trade_id: int):
    conn = get_db()
    try:
        cur = conn.execute("DELETE FROM trades WHERE id = ?", (trade_id,))
        conn.commit()
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Trade not found")
        _invalidate_portfolio_history_cache()
    finally:
        conn.close()
    return {"success": True, "deleted_id": trade_id}


@router.get("/portfolio")
async def get_portfolio():
    conn = get_db()
    try:
        rows = conn.execute(
            "SELECT * FROM trades ORDER BY date ASC, id ASC"
        ).fetchall()
    finally:
        conn.close()
    trades = [trade_row_to_dict(r) for r in rows]
    tickers = sorted({str(t["ticker"]).upper() for t in trades})
    prices: dict[str, float | None] = {}
    if tickers:
        fetched = await asyncio.gather(
            *[get_current_price(t) for t in tickers]
        )
        for t, p in zip(tickers, fetched):
            prices[t] = p

    fifo = calculate_pnl(
        [
            {
                "id": t["id"],
                "ticker": t["ticker"],
                "action": t["action"],
                "date": t["date"],
                "quantity": t["quantity"],
                "price_per_share": t["price_per_share"],
            }
            for t in trades
        ],
        prices,
    )
    pos_list = fifo["positions"]

    open_pos = [p for p in pos_list if p["status"] == "open" and p["net_quantity"] > 0]
    total_invested = sum(p["total_invested"] for p in open_pos)
    total_current_value = sum(
        (p["current_value"] or 0) for p in open_pos if p["current_value"] is not None
    )
    total_unrealized = sum(p["unrealized_pnl"] for p in open_pos)
    total_realized = sum(p["realized_pnl"] for p in pos_list)

    overall_pct = (
        (total_unrealized / total_invested * 100.0) if total_invested > 1e-9 else 0.0
    )

    best_t = None
    worst_t = None
    best_pct = float("-inf")
    worst_pct = float("inf")
    for p in open_pos:
        if p["total_invested"] <= 0:
            continue
        up = p["unrealized_pnl_pct"]
        if up > best_pct:
            best_pct = up
            best_t = p["ticker"]
        if up < worst_pct:
            worst_pct = up
            worst_t = p["ticker"]

    summary = {
        "total_invested": round(total_invested, 2),
        "total_current_value": round(total_current_value, 2),
        "total_unrealized_pnl": round(total_unrealized, 2),
        "total_realized_pnl": round(total_realized, 2),
        "overall_return_pct": round(overall_pct, 2),
        "best_performer": best_t,
        "worst_performer": worst_t,
    }

    for p in pos_list:
        p["total_pnl"] = round(
            float(p["unrealized_pnl"]) + float(p["realized_pnl"]), 2
        )

    return {"positions": pos_list, "summary": summary}


@router.get("/portfolio/history")
async def get_portfolio_history():
    now_ts = time.time()
    cache_hit = _PORTFOLIO_HISTORY_CACHE.get("history")
    if cache_hit is not None:
        payload, exp = cache_hit
        if now_ts < exp:
            return payload

    conn = get_db()
    try:
        rows = conn.execute(
            "SELECT * FROM trades ORDER BY date ASC, id ASC"
        ).fetchall()
    finally:
        conn.close()

    if not rows:
        payload = {"history": [], "start_value": 0.0, "end_value": 0.0}
        _PORTFOLIO_HISTORY_CACHE["history"] = (
            payload,
            now_ts + _PORTFOLIO_HISTORY_TTL,
        )
        return payload

    trades = [dict(r) for r in rows]
    by_date: dict[str, list[dict[str, Any]]] = {}
    for tr in trades:
        by_date.setdefault(str(tr["date"]), []).append(tr)

    all_dates = sorted(by_date.keys())
    lots_by_ticker: dict[str, list[list[float]]] = {}
    history: list[dict[str, Any]] = []

    for d in all_dates:
        day_trades = sorted(by_date[d], key=lambda x: x.get("id", 0))
        for tr in day_trades:
            sym = str(tr["ticker"]).upper()
            action = str(tr["action"]).upper()
            qty = float(tr["quantity"])
            px = float(tr["price_per_share"])
            lots = lots_by_ticker.setdefault(sym, [])
            if action == "BUY":
                lots.append([qty, px])
            else:
                rem = qty
                while rem > 1e-9 and lots:
                    take = min(lots[0][0], rem)
                    lots[0][0] -= take
                    rem -= take
                    if lots[0][0] <= 1e-9:
                        lots.pop(0)

        invested = 0.0
        qty_map: dict[str, float] = {}
        for sym, lots in lots_by_ticker.items():
            q = sum(l[0] for l in lots)
            if q > 1e-9:
                qty_map[sym] = q
                invested += sum(l[0] * l[1] for l in lots)

        day_value = 0.0
        if qty_map:
            syms = sorted(qty_map.keys())
            closes = await asyncio.gather(
                *[get_historical_close(sym, d) for sym in syms]
            )
            for sym, close_px in zip(syms, closes):
                if close_px is None:
                    continue
                day_value += qty_map[sym] * float(close_px)

        history.append(
            {
                "date": d,
                "value": round(day_value, 2),
                "invested": round(invested, 2),
            }
        )

    invested_today = history[-1]["invested"] if history else 0.0
    qty_map_today: dict[str, float] = {}
    for sym, lots in lots_by_ticker.items():
        q = sum(l[0] for l in lots)
        if q > 1e-9:
            qty_map_today[sym] = q

    today_value = 0.0
    if qty_map_today:
        syms = sorted(qty_map_today.keys())
        now_prices = await asyncio.gather(*[get_current_price(sym) for sym in syms])
        for sym, px in zip(syms, now_prices):
            if px is None:
                continue
            today_value += qty_map_today[sym] * float(px)

    today = datetime.now(timezone.utc).date().isoformat()
    today_point = {
        "date": today,
        "value": round(today_value, 2),
        "invested": round(float(invested_today), 2),
    }
    if history and history[-1]["date"] == today:
        history[-1] = today_point
    else:
        history.append(today_point)

    start_value = history[0]["value"] if history else 0.0
    end_value = history[-1]["value"] if history else 0.0
    payload = {
        "history": history,
        "start_value": round(float(start_value), 2),
        "end_value": round(float(end_value), 2),
    }
    _PORTFOLIO_HISTORY_CACHE["history"] = (
        payload,
        now_ts + _PORTFOLIO_HISTORY_TTL,
    )
    return payload


@router.get("/stats")
def get_stats():
    db_size_bytes = int(DB_PATH.stat().st_size) if DB_PATH.exists() else 0
    conn = get_db()
    try:
        rows = conn.execute("SELECT * FROM trades").fetchall()
    finally:
        conn.close()
    if not rows:
        return {
            "total_trades": 0,
            "total_buy_trades": 0,
            "total_sell_trades": 0,
            "unique_tickers": 0,
            "most_traded": None,
            "total_volume_traded": 0.0,
            "first_trade_date": None,
            "last_trade_date": None,
            "avg_trade_size": 0.0,
            "db_size_bytes": db_size_bytes,
        }

    trades = [dict(r) for r in rows]
    n = len(trades)
    buys = sum(1 for t in trades if t["action"] == "BUY")
    sells = sum(1 for t in trades if t["action"] == "SELL")
    tickers = [str(t["ticker"]).upper() for t in trades]
    unique = len(set(tickers))
    from collections import Counter

    mc = Counter(tickers)
    most = mc.most_common(1)[0][0] if mc else None
    vol = sum(float(t["total_cost"]) for t in trades)
    dates = sorted(t["date"] for t in trades)
    first_d, last_d = dates[0], dates[-1]
    avg_size = vol / n if n else 0.0

    return {
        "total_trades": n,
        "total_buy_trades": buys,
        "total_sell_trades": sells,
        "unique_tickers": unique,
        "most_traded": most,
        "total_volume_traded": round(vol, 2),
        "first_trade_date": first_d,
        "last_trade_date": last_d,
        "avg_trade_size": round(avg_size, 2),
        "db_size_bytes": db_size_bytes,
    }


# --- Watchlist ---
@router.get("/watchlist/prices")
async def watchlist_prices():
    tickers = await _read_watchlist()
    if not tickers:
        return []
    cards = await asyncio.gather(*[asyncio.to_thread(_price_card_sync, t) for t in tickers])
    return list(cards)


@router.get("/watchlist")
async def get_watchlist():
    return await _read_watchlist()


@router.delete("/watchlist/all")
async def clear_watchlist_all():
    await _write_watchlist([])
    return {"success": True, "watchlist": []}


@router.post("/watchlist/{ticker}")
async def add_watchlist_ticker(ticker: str):
    sym = ticker.strip().upper()
    items = await _read_watchlist()
    if sym in items:
        return {"success": False, "message": "Already in watchlist"}
    items.append(sym)
    await _write_watchlist(items)
    return {"success": True, "watchlist": sorted(set(items))}


@router.delete("/watchlist/{ticker}")
async def remove_watchlist_ticker(ticker: str):
    sym = ticker.strip().upper()
    items = await _read_watchlist()
    if sym not in items:
        return {"success": False, "message": "Ticker not in watchlist"}
    items = [x for x in items if x != sym]
    await _write_watchlist(items)
    return {"success": True, "watchlist": items}
