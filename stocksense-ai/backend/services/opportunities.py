"""News-first research ranking. Scores are transparent heuristics, never probabilities."""

import hashlib
import json
import math
import os
import re
import threading
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import httpx
import pandas as pd
from runtime import settings

from services.cache import TTLCache
from services.market import market
from services.news import published, safe_url
from services.symbols import canonical_symbol

VERSION = "news-catalyst-v1"
cache = TTLCache(12, 900)
reaction_cache = TTLCache(64, 300)
_budget_lock = threading.RLock()
US_SYMBOL = re.compile(r"[A-Z][A-Z0-9]{0,9}(?:-[A-Z0-9]{1,3})?\Z")
CATEGORY_POINTS = {
    "earnings": 23,
    "mergers_acquisitions": 25,
    "regulation": 22,
    "corporate_actions": 18,
    "technology": 15,
    "other": 10,
}


class FeedUnavailable(Exception):
    pass


def utcnow():
    return datetime.now(timezone.utc)


def valid_symbol(raw):
    if (
        not isinstance(raw, str)
        or not US_SYMBOL.fullmatch(raw)
        or raw.endswith(("-USD", "-USDT"))
    ):
        return None
    return canonical_symbol(raw)


def app_usage():
    path = settings.data_dir / "alphai-request-budget.json"
    try:
        data = json.loads(path.read_text())
    except FileNotFoundError:
        data = {}
    day = str(utcnow().date())
    return path, {
        "day": day,
        "calls": int(data.get("calls", 0)) if data.get("day") == day else 0,
    }


def reserve_alphai_call():
    # Persist across restarts; counts this app only, not other clients using the key.
    with _budget_lock:
        path, data = app_usage()
        if data["calls"] >= 90:
            raise FeedUnavailable(
                "AlphAI local budget exhausted (90 calls per UTC day)."
            )
        data["calls"] += 1
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(data))
        temporary.replace(path)


def read_alphai(hours):
    key = os.getenv("ALPHAI_API_KEY", "").strip()
    if not key:
        raise FeedUnavailable(
            "Add ALPHAI_API_KEY to the private backend .env and restart to enable AlphAI."
        )
    params = {
        "page_size": 20,
        "min_relevance": 7,
        "collapse": "story",
        "from_date": (utcnow() - timedelta(hours=hours)).isoformat(),
    }
    rows, truncated = [], False
    with httpx.Client(
        timeout=settings.provider_timeout, follow_redirects=False
    ) as client:
        for _ in range(2):
            reserve_alphai_call()
            response = client.get(
                "https://api.alphai.io/api/news/",
                params=params,
                headers={"Authorization": "Bearer " + key},
            )
            if response.status_code == 429:
                raise FeedUnavailable(
                    "AlphAI quota/rate limit reached. Try again later."
                )
            if response.status_code in {401, 403}:
                raise FeedUnavailable(
                    "AlphAI rejected access. Check the key and plan permissions."
                )
            response.raise_for_status()
            payload = response.json()
            rows.extend(payload.get("results", [])[:20])
            cursor = payload.get("next_cursor")
            truncated = bool(cursor)
            if not cursor:
                break
            params["cursor"] = cursor
    return rows, truncated


def normalize_alphai(raw):
    articles = []
    for row in raw:
        try:
            original, enriched = row.get("original") or {}, row.get("enrichment") or {}
            date = published(original.get("time_published"))
            title = str(original.get("title") or "")[:500]
            if not date or not title:
                continue
            if re.search(
                r"\b(?:meeting|scheduled|to host|will hold|to report|will report|preview)\b",
                title,
                re.I,
            ) and not re.search(
                r"\b(?:approv\w*|results|raises|cuts|agreement|votes)\b", title, re.I
            ):
                continue
            relevance = float(enriched.get("relevance_score", 0))
            if not math.isfinite(relevance) or not 1 <= relevance <= 10:
                continue
            category = str(enriched.get("category") or "other")
            # Broad macro read-across and insider sales are not company-specific catalysts.
            if category in {
                "macro_economy",
                "sector_analysis",
                "geopolitics",
                "commodities",
                "crypto",
                "insider",
                "market_movers",
            }:
                continue
            analyses = (enriched.get("ai_trading_insights") or {}).get(
                "ticker_analysis"
            ) or []
            for analysis in analyses[:20]:
                symbol = valid_symbol(analysis.get("ticker"))
                impact = analysis.get("impact_analysis") or {}
                direction = {"positive": "bullish", "negative": "bearish"}.get(
                    impact.get("sentiment")
                )
                if not symbol or not direction:
                    continue
                confidence = str(impact.get("confidence", "low")).lower()
                uid = str(
                    original.get("uid")
                    or hashlib.sha256(title.encode()).hexdigest()[:16]
                )
                articles.append(
                    {
                        "id": uid,
                        "story_id": str(row.get("story_id") or uid),
                        "symbol": symbol,
                        "company_name": symbol,
                        "title": title,
                        "published_at": date,
                        "ingested_at": published(original.get("time_ingested")),
                        "url": safe_url(original.get("url")),
                        "publisher": str(original.get("source_domain") or "AlphAI")[
                            :160
                        ],
                        "category": category,
                        "direction": direction,
                        "relevance": relevance,
                        "confidence": confidence,
                        "reasoning": str(
                            impact.get("reasoning")
                            or impact.get("summary")
                            or "Provider assigned ticker-specific directional sentiment."
                        )[:1200],
                        "analysis_source": "AlphAI model interpretation (unverified)",
                        "simulated": False,
                    }
                )
        except (AttributeError, TypeError, ValueError):
            continue
    return articles


# Conservative fallback: multiple related tickers, M&A roles, meetings and previews abstain.
PATTERNS = [
    (
        "bearish",
        "earnings",
        r"\b(?:misses? (?:earnings|estimates|expectations)|cuts? (?:its )?(?:guidance|outlook)|lowers? (?:its )?(?:guidance|outlook)|profit warning)\b",
    ),
    (
        "bullish",
        "earnings",
        r"\b(?:beats? (?:earnings|estimates|expectations)|raises? (?:its )?(?:guidance|outlook)|lifts? (?:its )?(?:guidance|outlook))\b",
    ),
    (
        "bearish",
        "regulation",
        r"\b(?:fda reject\w*|fails? (?:a |the )?(?:clinical |phase \d )?trial|trial fails?|approval denied)\b",
    ),
    (
        "bullish",
        "regulation",
        r"\b(?:fda approv\w*|wins? fda approval|receives? fda approval)\b",
    ),
    (
        "bearish",
        "corporate_actions",
        r"\b(?:stock offering|share offering|files? for bankruptcy|contract terminated)\b",
    ),
    (
        "bullish",
        "corporate_actions",
        r"\b(?:wins? (?:a |the )?(?:major |new )?contract|awarded (?:a |the )?contract|announces? (?:a )?share buyback)\b",
    ),
]


def normalize_yahoo(raw):
    out = []
    for row in raw:
        try:
            tickers = list(
                dict.fromkeys(
                    filter(
                        None, (valid_symbol(t) for t in row.get("relatedTickers", []))
                    )
                )
            )
            if len(tickers) != 1:
                continue
            title = str(row.get("title") or "")[:500]
            if re.search(
                r"\b(?:meeting|scheduled|to report|will report|preview|acquir\w*|merger|takeover|buyout)\b",
                title,
                re.I,
            ):
                continue
            hits = [
                (side, category)
                for side, category, pattern in PATTERNS
                if re.search(pattern, title, re.I)
            ]
            if not hits or len({side for side, _ in hits}) != 1:
                continue
            timestamp = datetime.fromtimestamp(
                float(row["providerPublishTime"]), timezone.utc
            ).isoformat()
            if not published(timestamp):
                continue
            side, category = hits[0]
            uid = str(
                row.get("uuid") or hashlib.sha256(title.encode()).hexdigest()[:16]
            )
            out.append(
                {
                    "id": uid,
                    "story_id": uid,
                    "symbol": tickers[0],
                    "company_name": tickers[0],
                    "title": title,
                    "url": safe_url(row.get("link")),
                    "publisher": str(row.get("publisher") or "Yahoo search")[:160],
                    "published_at": timestamp,
                    "category": category,
                    "direction": side,
                    "confidence": "low",
                    "relevance": 6,
                    "reasoning": "Single provider-linked ticker and an explicit directional event phrase in the headline. Entity association and interpretation require verification.",
                    "analysis_source": "Conservative local headline rules",
                    "simulated": False,
                }
            )
        except (TypeError, ValueError, KeyError, OverflowError, OSError):
            continue
    return out


def read_yahoo():
    import yfinance as yf

    market.ticker(
        "AAPL"
    )  # Initialize the existing bounded HTTP session, not a stock universe.
    queries = ["earnings guidance", "FDA approval", "contract award", "stock offering"]

    def fetch(query):
        try:
            result = yf.Search(
                query,
                max_results=0,
                lists_count=0,
                news_count=8,
                include_cb=False,
                session=market.session,
                timeout=settings.provider_timeout,
            )
            return result.news
        except Exception:
            return None

    with ThreadPoolExecutor(max_workers=4) as pool:
        pages = list(pool.map(fetch, queries))
    failures = sum(page is None for page in pages)
    if failures == len(queries):
        raise FeedUnavailable(
            "Public news search is unavailable. No simulated fallback was used."
        )
    return [article for page in pages if page for article in page], failures


def demo_articles():
    now = utcnow()
    result = []
    for side, prefix, phrase in [
        ("bullish", "POS", "raises guidance after earnings beat"),
        ("bearish", "NEG", "cuts outlook following earnings miss"),
    ]:
        for i, letter in enumerate("ABCDE"):
            symbol = prefix + letter
            result.append(
                {
                    "id": "DEMO_" + symbol,
                    "story_id": "DEMO_" + symbol,
                    "symbol": symbol,
                    "company_name": "SIMULATED Research Company " + letter,
                    "title": f"SIMULATED: {symbol} {phrase}",
                    "published_at": (now - timedelta(hours=i * 3 + 1)).isoformat(),
                    "url": None,
                    "publisher": "Authored synthetic fixture",
                    "category": "earnings",
                    "direction": side,
                    "relevance": 9 - i * 0.3,
                    "confidence": "high",
                    "reasoning": "Illustrative catalyst; not real company news.",
                    "analysis_source": "Synthetic fixture",
                    "simulated": True,
                }
            )
    return result


def rank_articles(articles, hours, now=None):
    now = now or utcnow()
    groups = defaultdict(list)
    seen = set()
    for article in sorted(articles, key=lambda item: item["published_at"]):
        date = datetime.fromisoformat(article["published_at"])
        age = (now - date).total_seconds() / 3600
        if age < 0 or age > hours:
            continue
        key = (article["symbol"], article["story_id"])
        title_key = (
            article["symbol"],
            re.sub(r"\W+", " ", article["title"]).casefold().strip(),
        )
        url_key = (article["symbol"], article.get("url")) if article.get("url") else key
        if key in seen or title_key in seen or url_key in seen:
            continue
        seen.update([key, title_key, url_key])
        materiality = CATEGORY_POINTS.get(article["category"], 10)
        confidence = {"high": 25, "medium": 17, "low": 9}.get(article["confidence"], 9)
        freshness = round(25 * 2 ** (-age / 24), 1)
        relevance = round(15 * article["relevance"] / 10, 1)
        points = {
            "materiality": materiality,
            "directional_evidence": confidence,
            "recency": freshness,
            "relevance": relevance,
        }
        weight = sum(points.values())
        groups[article["symbol"]].append(
            {
                **article,
                "age_hours": round(age, 1),
                "components": points,
                "weight": weight,
            }
        )
    candidates, mixed = [], []
    for symbol, rows in groups.items():
        signed = sum(
            r["weight"] * (1 if r["direction"] == "bullish" else -1) for r in rows
        )
        total = sum(r["weight"] for r in rows)
        agreement = abs(signed) / total
        if agreement < 0.35:
            mixed.append(symbol)
            continue
        side = "bullish" if signed > 0 else "bearish"
        supporting = sorted(
            (r for r in rows if r["direction"] == side),
            key=lambda r: r["weight"],
            reverse=True,
        )
        best = supporting[0]
        support = min(10, 3 * (len(supporting) - 1))
        score = round(min(100, (best["weight"] + support) * agreement), 1)
        candidates.append(
            {
                "symbol": symbol,
                "company_name": best["company_name"],
                "direction": side,
                "score": score,
                "components": {
                    **best["components"],
                    "supporting_stories": support,
                    "agreement_multiplier": round(agreement, 3),
                },
                "category": best["category"],
                "title": best["title"],
                "reasoning": best["reasoning"],
                "analysis_source": best["analysis_source"],
                "news_confidence": best["confidence"],
                "latest_news_at": max(r["published_at"] for r in rows),
                "earliest_scanned_news_at": min(r["published_at"] for r in rows),
                "supporting_count": len(supporting),
                "opposing_count": len(rows) - len(supporting),
                "evidence": sorted(rows, key=lambda r: r["published_at"], reverse=True)[
                    :5
                ],
                "reaction": {
                    "status": "not_checked",
                    "note": "Price reaction is unverified. The event may already be reflected in price.",
                },
            }
        )
    return (
        {
            side: sorted(
                (r for r in candidates if r["direction"] == side),
                key=lambda r: (-r["score"], r["symbol"]),
            )[:5]
            for side in ("bullish", "bearish")
        },
        len(groups),
        mixed,
    )


def get_opportunities(hours=48, source="auto"):
    chosen = (
        "demo"
        if settings.demo
        else ("alphai" if os.getenv("ALPHAI_API_KEY", "").strip() else "yahoo")
        if source == "auto"
        else source
    )
    if settings.demo:
        chosen = "demo"
    key = f"{chosen}:{hours}:{settings.data_dir}:{VERSION}"
    with cache.lock:
        hit = cache.get(key)
        if hit is not None:
            return hit
        result = {
            "status": "available",
            "source": chosen,
            "simulated": settings.demo,
            "generated_at": utcnow().isoformat(),
            "lookback_hours": hours,
            "score_version": VERSION,
            "score_type": "Experimental catalyst score; not a probability",
            "bullish": [],
            "bearish": [],
            "reason": None,
            "scanned_articles": 0,
            "eligible_tickers": 0,
            "mixed_excluded": [],
            "truncated": False,
            "cache_seconds": 900,
            "alphai_configured": bool(os.getenv("ALPHAI_API_KEY", "").strip()),
            "coverage": "Ranked only within the sampled news feed, not the whole market. US-style ticker tags; listing and liquidity are not independently verified.",
            "methodology": "Materiality (25) + directional evidence (25) + freshness (25, 24h half-life) + relevance (15) + supporting stories (10), reduced by opposing evidence. Reprints count once. Generic meetings are not directional catalysts. No demonstrated predictive edge.",
        }
        try:
            if chosen == "demo":
                raw = articles = demo_articles()
            elif chosen == "alphai":
                raw, result["truncated"] = read_alphai(hours)
                articles = normalize_alphai(raw)
            else:
                raw, failures = read_yahoo()
                articles = normalize_yahoo(raw)
                result["truncated"] = True
                if failures:
                    result.update(
                        status="partial",
                        reason="Some public news searches failed; rankings use the available results.",
                    )
            result["scanned_articles"] = len(raw)
            ranked, count, mixed = rank_articles(articles, hours)
            result.update(ranked, eligible_tickers=count, mixed_excluded=mixed)
            if not ranked["bullish"] and not ranked["bearish"]:
                result.update(
                    status="empty",
                    reason="No sufficiently specific directional catalysts in the sampled news. No candidates were invented to fill the lists.",
                )
            elif any(len(ranked[s]) < 5 for s in ranked):
                result.update(
                    status="partial",
                    reason="Fewer than five qualifying candidates on one or both sides. Neutral, ambiguous and mixed stories are excluded.",
                )
        except FeedUnavailable as exc:
            result.update(
                status="needs_configuration"
                if chosen == "alphai" and not os.getenv("ALPHAI_API_KEY", "").strip()
                else "unavailable",
                reason=str(exc),
            )
        except Exception:
            result.update(
                status="unavailable",
                reason="News provider unavailable or incompatible response. No simulated candidates substituted.",
            )
        cache.set(key, result)
        return result


def price_reaction(symbol, at):
    symbol = canonical_symbol(symbol)
    if (
        not valid_symbol(symbol)
        or at.tzinfo is None
        or at > utcnow()
        or at < utcnow() - timedelta(hours=168)
    ):
        raise ValueError(
            "A recent timezone-aware publication time and US ticker are required"
        )
    if settings.demo:
        return {
            "status": "simulated",
            "simulated": True,
            "note": "Demo does not claim an observed price reaction.",
        }
    key = f"{symbol}:{at.isoformat()}"
    with reaction_cache.lock:
        hit = reaction_cache.get(key)
        if hit is not None:
            return hit
        result = {
            "status": "unavailable",
            "simulated": False,
            "note": "Reaction since the last completed 15-minute bar before this scanned article. Unknown quote delay; not proof the news caused the move or that upside/downside remains.",
        }
        try:
            frame = market.ticker(symbol).history(
                period="5d", interval="15m", prepost=True, auto_adjust=False
            )
            if getattr(frame.index, "tz", None) is None:
                return result
            ends = pd.to_datetime(frame.index, utc=True) + pd.Timedelta(minutes=15)
            complete = frame.loc[ends <= pd.Timestamp(utcnow())]
            complete_ends = ends[ends <= pd.Timestamp(utcnow())]
            before = complete.loc[complete_ends <= pd.Timestamp(at)]
            if (
                not before.empty
                and not complete.empty
                and complete_ends[-1] > pd.Timestamp(at)
            ):
                start, latest = (
                    float(before.Close.iloc[-1]),
                    float(complete.Close.iloc[-1]),
                )
                if (
                    math.isfinite(start)
                    and math.isfinite(latest)
                    and start > 0
                    and latest > 0
                ):
                    result.update(
                        status="available",
                        symbol=symbol,
                        before_price=start,
                        latest_price=latest,
                        change_pct=round((latest / start - 1) * 100, 2),
                        before_as_of=(
                            pd.to_datetime(before.index[-1], utc=True)
                            + pd.Timedelta(minutes=15)
                        ).isoformat(),
                        latest_as_of=complete_ends[-1].isoformat(),
                        source="Yahoo Finance via yfinance, completed 15-minute bars",
                    )
        except Exception:
            pass
        reaction_cache.set(key, result)
        return result
