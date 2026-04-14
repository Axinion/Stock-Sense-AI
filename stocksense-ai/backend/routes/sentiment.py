import os
import threading
import time
from datetime import datetime, timezone
from typing import Any

import requests
import yfinance as yf
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse
from transformers import pipeline

router = APIRouter()

NEWS_API_URL = "https://newsapi.org/v2/everything"

finbert_pipeline = None
_finbert_lock = threading.Lock()

_AGGREGATE_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_AGGREGATE_CACHE_TTL = 300.0


def _parse_published(s: str | None) -> datetime:
    if not s:
        return datetime.min.replace(tzinfo=timezone.utc)
    try:
        if s.endswith("Z"):
            s = s.replace("Z", "+00:00")
        return datetime.fromisoformat(s)
    except ValueError:
        return datetime.min.replace(tzinfo=timezone.utc)


def _company_name_for_ticker(ticker: str) -> str | None:
    try:
        t = yf.Ticker(ticker.strip().upper())
        info = t.info or {}
        name = info.get("longName") or info.get("shortName") or info.get("displayName")
        if name and str(name).strip():
            return str(name).strip()
    except Exception:
        pass
    return None


def _newsapi_request(query: str, page_size: int, api_key: str) -> list[dict]:
    params = {
        "q": query,
        "sortBy": "publishedAt",
        "pageSize": min(page_size, 100),
        "language": "en",
        "apiKey": api_key,
    }
    resp = requests.get(NEWS_API_URL, params=params, timeout=10)
    data = resp.json()
    if data.get("status") == "error":
        raise RuntimeError(data.get("message", "NewsAPI error"))
    if resp.status_code != 200:
        raise RuntimeError(data.get("message", f"HTTP {resp.status_code}"))
    return data.get("articles") or []


def _normalize_raw_article(a: dict) -> dict:
    src = a.get("source") or {}
    source_name = src.get("name") if isinstance(src, dict) else str(src or "")
    pub = a.get("publishedAt")
    return {
        "title": a.get("title") or "",
        "description": a.get("description"),
        "url": a.get("url") or "",
        "source": source_name or "",
        "published_at": pub,
        "sentiment": None,
        "_sort_key": _parse_published(pub),
    }


def _merge_dedupe_take(
    raw_lists: list[list[dict]],
    count: int,
) -> list[dict]:
    by_url: dict[str, dict] = {}
    for lst in raw_lists:
        for a in lst:
            norm = _normalize_raw_article(a)
            url = norm["url"] or f"__nourl__{id(a)}"
            existing = by_url.get(url)
            if existing is None or norm["_sort_key"] > existing["_sort_key"]:
                by_url[url] = norm

    merged = list(by_url.values())
    merged.sort(key=lambda x: x["_sort_key"], reverse=True)
    out = []
    for item in merged[:count]:
        item.pop("_sort_key", None)
        out.append(item)
    return out


def fetch_news_articles(ticker: str, count: int) -> list[dict]:
    """
    Fetch merged NewsAPI articles for a ticker (symbol + company name queries).
    sentiment field is None until scored.
    """
    api_key = os.getenv("NEWS_API_KEY")
    if not api_key or not api_key.strip():
        raise ValueError("NEWS_API_KEY not configured")

    sym = ticker.strip().upper()
    cap = max(1, min(count, 20))

    lists_to_merge: list[list[dict]] = []
    try:
        lists_to_merge.append(_newsapi_request(sym, cap, api_key))
    except Exception as e:
        raise RuntimeError(str(e)) from e

    company = _company_name_for_ticker(sym)
    if company and company.upper() != sym:
        try:
            lists_to_merge.append(_newsapi_request(company, cap, api_key))
        except Exception:
            pass

    merged = _merge_dedupe_take(lists_to_merge, cap)
    return merged


def _ensure_finbert():
    global finbert_pipeline
    if finbert_pipeline is not None:
        return finbert_pipeline
    with _finbert_lock:
        if finbert_pipeline is not None:
            return finbert_pipeline
        print("Loading FinBERT model...")
        finbert_pipeline = pipeline(
            "text-classification",
            model="ProsusAI/finbert",
            device=-1,
        )
        print("FinBERT ready.")
    return finbert_pipeline


def score_sentiment(text: str) -> dict[str, Any]:
    """
    Run FinBERT on text (truncated to 512 tokens by the pipeline).
    Returns bullish/bearish/neutral with score in [0, 1].
    """
    if not text or not str(text).strip():
        return {"label": "neutral", "score": 0.0}
    try:
        clf = _ensure_finbert()
        results = clf(
            str(text)[:10000],
            truncation=True,
            max_length=512,
        )
        if not results:
            return {"label": "neutral", "score": 0.0}
        r0 = results[0] if isinstance(results, list) else results
        label_raw = str(r0.get("label", "neutral")).lower()
        score = float(r0.get("score", 0.0))

        if "positive" in label_raw:
            return {"label": "bullish", "score": score}
        if "negative" in label_raw:
            return {"label": "bearish", "score": score}
        return {"label": "neutral", "score": score}
    except Exception:
        return {"label": "neutral", "score": 0.0}


def _score_articles(articles: list[dict]) -> None:
    for a in articles:
        title = a.get("title") or ""
        desc = a.get("description")
        if desc:
            blob = f"{title} {desc}"
        else:
            blob = title
        a["sentiment"] = score_sentiment(blob)


def _weighted_score_and_label(articles: list[dict]) -> tuple[float, str]:
    if not articles:
        return 0.0, "Neutral"

    contributions: list[float] = []
    for a in articles:
        s = a.get("sentiment") or {}
        lab = s.get("label", "neutral")
        sc = float(s.get("score", 0.0))
        if lab == "bullish":
            contributions.append(1.0 * sc)
        elif lab == "bearish":
            contributions.append(-1.0 * sc)
        else:
            contributions.append(0.0)

    w = sum(contributions) / len(contributions)
    w = max(-1.0, min(1.0, w))
    if w > 0.2:
        overall = "Bullish"
    elif w < -0.2:
        overall = "Bearish"
    else:
        overall = "Neutral"
    return w, overall


def _aggregate_payload(ticker: str, articles: list[dict]) -> dict[str, Any]:
    n = len(articles)
    bullish = sum(1 for a in articles if (a.get("sentiment") or {}).get("label") == "bullish")
    bearish = sum(1 for a in articles if (a.get("sentiment") or {}).get("label") == "bearish")
    neutral = sum(1 for a in articles if (a.get("sentiment") or {}).get("label") == "neutral")

    if n == 0:
        return {
            "ticker": ticker.strip().upper(),
            "overall_label": "Neutral",
            "weighted_score": 0.0,
            "bullish_pct": 0.0,
            "bearish_pct": 0.0,
            "neutral_pct": 0.0,
            "article_count": 0,
            "articles": [],
        }

    bullish_pct = round(100.0 * bullish / n, 2)
    bearish_pct = round(100.0 * bearish / n, 2)
    neutral_pct = round(100.0 * neutral / n, 2)
    w_score, overall = _weighted_score_and_label(articles)

    return {
        "ticker": ticker.strip().upper(),
        "overall_label": overall,
        "weighted_score": round(w_score, 4),
        "bullish_pct": bullish_pct,
        "bearish_pct": bearish_pct,
        "neutral_pct": neutral_pct,
        "article_count": n,
        "articles": articles,
    }


def _fetch_and_score(ticker: str, count: int) -> list[dict]:
    articles = fetch_news_articles(ticker, count)
    _score_articles(articles)
    return articles


@router.get("/")
def root():
    return {"module": "sentiment", "status": "ready"}


@router.get("/news/{ticker}")
def get_news(
    ticker: str,
    count: int = Query(10, ge=1, le=20),
):
    """
    Recent news for a ticker from NewsAPI (symbol + company name), deduped by URL, with FinBERT sentiment per article.
    """
    try:
        articles = _fetch_and_score(ticker, count)
        return articles
    except ValueError:
        return JSONResponse(
            status_code=422,
            content={"error": "NEWS_API_KEY not configured"},
        )
    except RuntimeError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e)) from e


@router.get("/aggregate/{ticker}")
def get_aggregate(
    ticker: str,
    count: int = Query(10, ge=1, le=20),
):
    """
    News + sentiment with aggregate meter; results cached 5 minutes per ticker/count key.
    """
    sym = ticker.strip().upper()
    cache_key = f"{sym}:{count}"
    now = time.time()
    hit = _AGGREGATE_CACHE.get(cache_key)
    if hit is not None:
        ts, payload = hit
        if now - ts < _AGGREGATE_CACHE_TTL:
            return payload

    try:
        articles = _fetch_and_score(ticker, count)
        payload = _aggregate_payload(sym, articles)
        _AGGREGATE_CACHE[cache_key] = (now, payload)
        return payload
    except ValueError:
        return JSONResponse(
            status_code=422,
            content={"error": "NEWS_API_KEY not configured"},
        )
    except RuntimeError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e)) from e
