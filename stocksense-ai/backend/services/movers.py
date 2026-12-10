"""Session-separated US mover snapshots and headline-supported possible catalysts."""

import math
import re
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

import exchange_calendars as xcals
import httpx
import pandas as pd
from runtime import settings

from services.cache import TTLCache
from services.news import fetch_articles
from services.symbols import canonical_symbol

cache = TTLCache(32, 120)
news_cache = TTLCache(64, 300)
NY = ZoneInfo("America/New_York")
SOURCE = "TradingView public scanner (unofficial; delay unknown)"
EXCHANGES = ["NASDAQ", "NYSE", "AMEX"]


def session_date(session, now=None):
    now = (now or datetime.now(timezone.utc)).astimezone(NY)
    calendar = xcals.get_calendar("XNYS")
    day = pd.Timestamp(now.date())
    # A pre-open regular list belongs to the previous session, not this morning.
    if session == "regular" and now.time() < time(9, 30):
        day -= pd.Timedelta(days=1)
    return calendar.date_to_session(day, direction="previous").date()


def number(value):
    try:
        n = float(value)
        return n if math.isfinite(n) else None
    except (ValueError, TypeError):
        return None


def scan(session, ascending, date, min_price, min_volume):
    extended = session == "premarket"
    price = "premarket_close" if extended else "close"
    change = "premarket_change" if extended else "change"
    volume = "premarket_volume" if extended else "volume"
    stamp = "premarket_time" if extended else "time"
    start = datetime.combine(date, time.min, NY).timestamp()
    end = datetime.combine(date + timedelta(days=1), time.min, NY).timestamp()
    columns = ["name", "description", price, change, volume, stamp, "currency"]
    filters = [
        {"left": "type", "operation": "equal", "right": "stock"},
        {"left": "is_primary", "operation": "equal", "right": True},
        {"left": "exchange", "operation": "in_range", "right": EXCHANGES},
        {"left": "currency", "operation": "equal", "right": "USD"},
        {"left": price, "operation": "egreater", "right": min_price},
        {"left": volume, "operation": "egreater", "right": min_volume},
        {"left": stamp, "operation": "egreater", "right": start},
        {"left": stamp, "operation": "less", "right": end},
        {"left": change, "operation": "less" if ascending else "greater", "right": 0},
    ]
    with httpx.Client(
        timeout=settings.provider_timeout, follow_redirects=False
    ) as client:
        response = client.post(
            "https://scanner.tradingview.com/america/scan",
            json={
                "filter": filters,
                "columns": columns,
                "sort": {"sortBy": change, "sortOrder": "asc" if ascending else "desc"},
                "range": [0, 50],
            },
        )
        response.raise_for_status()
        return response.json().get("data", [])


def normalize(rows, session, date, ascending, min_price, min_volume):
    out, seen = [], set()
    for raw in rows:
        try:
            symbol, name, price, change, volume, stamp, currency = raw["d"]
            symbol = canonical_symbol(symbol)
            price, change, volume, stamp = map(number, [price, change, volume, stamp])
            if None in (price, change, volume, stamp) or currency != "USD":
                continue
            as_of = datetime.fromtimestamp(stamp, timezone.utc)
            if (
                as_of.astimezone(NY).date() != date
                or as_of > datetime.now(timezone.utc)
                or price < min_price
                or price <= 0
                or volume < min_volume
                or (change >= 0 if ascending else change <= 0)
                or symbol in seen
            ):
                continue
            seen.add(symbol)
            out.append(
                {
                    "symbol": symbol,
                    "name": str(name)[:160],
                    "price": price,
                    "change_pct": change,
                    "volume": volume,
                    "currency": "USD",
                    "as_of": as_of.isoformat(),
                    "session": session,
                }
            )
        except (
            KeyError,
            TypeError,
            ValueError,
            AttributeError,
            OverflowError,
            OSError,
        ):
            continue
    return sorted(out, key=lambda row: row["change_pct"], reverse=not ascending)[:5]


def get_movers(session="premarket", min_price=1, min_volume=10000):
    date = session_date(session)
    key = f"{session}:{date}:{min_price}:{min_volume}:{settings.demo}"
    with cache.lock:
        hit = cache.get(key)
        if hit is not None:
            return hit
        result = {
            "session": session,
            "session_date": str(date),
            "source": SOURCE,
            "simulated": settings.demo,
            "retrieved_at": datetime.now(timezone.utc).isoformat(),
            "delay": "Unknown; not a real-time feed",
            "cache_seconds": 120,
            "universe": f"US primary stocks on NASDAQ/NYSE/AMEX; USD; price ≥ ${min_price:g}; session volume ≥ {min_volume:,}",
            "basis": "Percentage change versus previous regular-session close",
            "gainers": [],
            "losers": [],
            "status": "available",
            "reason": None,
        }
        if settings.demo:
            result.update(source="Authored synthetic mover fixtures", delay="Simulated")
            for side, sign in [("gainers", 1), ("losers", -1)]:
                result[side] = [
                    {
                        "symbol": symbol,
                        "name": f"SIMULATED {symbol}",
                        "price": 100 + i,
                        "change_pct": sign * (25 - i * 3),
                        "volume": 100000 + i,
                        "currency": "USD",
                        "session": session,
                        "as_of": result["retrieved_at"],
                    }
                    for i, symbol in enumerate(
                        ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL"]
                        if sign == 1
                        else ["TSLA", "META", "NFLX", "INTC", "AMD"]
                    )
                ]
        else:
            failures = 0
            for side, ascending in [("gainers", False), ("losers", True)]:
                try:
                    result[side] = normalize(
                        scan(session, ascending, date, min_price, min_volume),
                        session,
                        date,
                        ascending,
                        min_price,
                        min_volume,
                    )
                except Exception:
                    failures += 1
            if failures:
                result.update(
                    status="partial" if failures == 1 else "unavailable",
                    reason="Scanner unavailable or rate limited. No simulated fallback.",
                )
            elif not result["gainers"] and not result["losers"]:
                result.update(
                    status="empty",
                    reason="No matching quotes for this session date. Try regular session or lower the filters.",
                )
        if result["status"] == "available" and any(
            len(result[side]) < 5 for side in ("gainers", "losers")
        ):
            result.update(
                status="partial",
                reason="Fewer than five matching quotes on one or both sides for this session date. Rankings reflect available provider coverage.",
            )
        cache.set(key, result)
        return result


CATALYSTS = {
    "Earnings / guidance": ("earnings", "revenue", "profit", "guidance", "outlook"),
    "Merger / acquisition": (
        "acquisition",
        "acquire",
        "acquires",
        "to buy",
        "purchases",
        "merger",
        "buyout",
        "takeover",
    ),
    "Clinical / regulatory update": ("fda", "approval", "clinical", "trial"),
    "Contract / partnership": ("contract", "partnership", "agreement", "order"),
    "Analyst action": ("upgrade", "downgrade", "price target"),
    "Financing / capital change": ("offering", "dilution", "financing", "stock split"),
}


def company_news(symbol, name):
    symbol = canonical_symbol(symbol)
    key = f"{symbol}:{name}:{settings.demo}:{settings.news_provider}"
    with news_cache.lock:
        hit = news_cache.get(key)
        if hit is not None:
            return hit
        result = {
            "symbol": symbol,
            "simulated": settings.demo,
            "articles": [],
            "possible_catalysts": [],
            "status": "available",
            "explanation": "News context only. A matching headline does not establish the cause of a price move.",
            "window_hours": 72,
            "retrieved_at": datetime.now(timezone.utc).isoformat(),
        }
        try:
            rows = fetch_articles(symbol, 10, company_name=name)
            cutoff = datetime.now(timezone.utc) - timedelta(hours=72)
            result["articles"] = [
                a
                for a in rows
                if a["published_at"]
                and (
                    settings.demo or datetime.fromisoformat(a["published_at"]) >= cutoff
                )
            ][:5]
            for label, words in CATALYSTS.items():
                ids = [
                    a["id"]
                    for a in result["articles"]
                    if any(
                        re.search(r"\b" + re.escape(word) + r"\b", a["title"], re.I)
                        for word in words
                    )
                ]
                if ids:
                    result["possible_catalysts"].append(
                        {"topic": label, "article_ids": ids}
                    )
            if not result["articles"]:
                result.update(
                    status="empty",
                    explanation="No recent company headlines found. The reason for the move is unconfirmed.",
                )
        except Exception:
            result.update(
                status="unavailable",
                explanation="News provider unavailable. The reason for the move is unconfirmed.",
            )
        news_cache.set(key, result)
        return result
