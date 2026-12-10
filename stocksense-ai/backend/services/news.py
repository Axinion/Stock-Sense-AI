"""News normalization, provenance and explicit sentiment availability."""

import hashlib
import math
import os
import re
import threading
from collections import Counter
from datetime import datetime, timezone
from urllib.parse import urlsplit, urlunsplit

import httpx
from runtime import settings

from services.cache import TTLCache
from services.symbols import canonical_symbol

ALIASES = {
    "AAPL": ["Apple"],
    "MOD": ["Modexus", "Modine"],
    "TSLA": ["Tesla"],
    "NVDA": ["Nvidia"],
    "MSFT": ["Microsoft"],
    "GOOGL": ["Alphabet", "Google"],
    "AMZN": ["Amazon"],
    "SPY": ["S&P 500", "SPDR"],
}
MODEL_ID = "ProsusAI/finbert"
_LOCK = threading.RLock()
_pipeline = None
cache = TTLCache(128, 300)
stats = Counter()


def safe_url(raw):
    try:
        p = urlsplit(raw or "")
        if (
            p.scheme not in {"http", "https"}
            or not p.hostname
            or p.username
            or p.password
        ):
            return None
        return urlunsplit((p.scheme, p.netloc, p.path, "", ""))
    except ValueError:
        return None


def published(raw):
    try:
        value = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if value.tzinfo is None or value > datetime.now(timezone.utc):
            return None
        return value.astimezone(timezone.utc).isoformat()
    except (ValueError, AttributeError, TypeError):
        return None


def normalize_articles(raw_lists, symbol, count=20, company_name=None):
    seen_urls, seen_titles, out = set(), set(), []
    for raw in [a for group in raw_lists for a in group]:
        title = str(raw.get("title") or "")[:500]
        title_key = re.sub(r"\W+", " ", title).strip().casefold()
        url = safe_url(raw.get("url"))
        if not title_key or title_key in seen_titles or (url and url in seen_urls):
            continue
        seen_titles.add(title_key)
        if url:
            seen_urls.add(url)
        text = title + " " + str(raw.get("description") or "")[:600]
        aliases = ALIASES.get(symbol, [company_name] if company_name else [])
        relevant = any(
            re.search(r"\b" + re.escape(alias) + r"\b", text, re.I) for alias in aliases
        )
        relevance = "matched_entity_alias" if relevant else "unknown_or_ambiguous"
        source = raw.get("source") or {}
        out.append(
            {
                "id": "N"
                + hashlib.sha256((url or title_key).encode()).hexdigest()[:12],
                "title": title,
                "description": str(raw.get("description") or "")[:600],
                "url": url,
                "source": str(source.get("name") or "unknown")[:200]
                if isinstance(source, dict)
                else str(source)[:200],
                "published_at": published(raw.get("publishedAt")),
                "retrieved_at": datetime.now(timezone.utc).isoformat(),
                "ticker_relevance": relevance,
                "status": "available",
                "sentiment": None,
                "simulated": settings.demo,
            }
        )
    out.sort(key=lambda a: a["published_at"] or "", reverse=True)
    return out[:count]


def ensure_finbert():
    global _pipeline
    with _LOCK:
        if _pipeline is None:
            from transformers import (
                AutoModelForSequenceClassification,
                AutoTokenizer,
                pipeline,
            )

            model = AutoModelForSequenceClassification.from_pretrained(
                MODEL_ID,
                revision=settings.finbert_revision,
                local_files_only=True,
                cache_dir=settings.data_dir / "finbert",
            )
            tokenizer = AutoTokenizer.from_pretrained(
                MODEL_ID,
                revision=settings.finbert_revision,
                local_files_only=True,
                cache_dir=settings.data_dir / "finbert",
            )
            if set(str(v).lower() for v in model.config.id2label.values()) != {
                "positive",
                "negative",
                "neutral",
            }:
                raise ValueError("Unexpected FinBERT label mapping")
            _pipeline = pipeline(
                "text-classification", model=model, tokenizer=tokenizer, device=-1
            )
        return _pipeline


def score_batch(texts):
    if not texts:
        return []
    try:
        with _LOCK:
            clf = ensure_finbert()
            raw = clf(texts, truncation=True, max_length=512, batch_size=8, top_k=None)
        result = []
        for text, item in zip(texts, raw):
            p = {str(entry["label"]).lower(): float(entry["score"]) for entry in item}
            if (
                not text.strip()
                or set(p) != {"positive", "negative", "neutral"}
                or not all(math.isfinite(v) and 0 <= v <= 1 for v in p.values())
                or abs(sum(p.values()) - 1) > 1e-4
            ):
                result.append(
                    {"status": "unavailable", "reason": "invalid_text_or_probabilities"}
                )
            else:
                lab = max(p, key=p.get)
                result.append(
                    {
                        "status": "available",
                        "label": lab,
                        "score": p[lab],
                        "probabilities": p,
                        "model": MODEL_ID,
                        "revision": settings.finbert_revision,
                    }
                )
        if len(result) != len(texts):
            raise ValueError("Incorrect batch length")
        with _LOCK:
            stats["scored"] += sum(r["status"] == "available" for r in result)
            stats["failed"] += sum(r["status"] != "available" for r in result)
        return result
    except Exception:
        with _LOCK:
            stats["failed"] += len(texts)
        return [
            {"status": "unavailable", "reason": "model_not_ready_or_inference_failed"}
            for _ in texts
        ]


def fetch_articles(symbol, count, company_name=None):
    symbol = canonical_symbol(symbol)
    if settings.demo:
        # Authored illustrative fixtures. Fixed scores are not FinBERT evaluations.
        rows = []
        for i, (tone, description) in enumerate(
            [
                ("positive", "Illustrative company revenue increased."),
                ("negative", "Illustrative costs increased."),
                ("neutral", "Illustrative company scheduled an update."),
            ]
        ):
            p = {name: 0.1 for name in ["positive", "negative", "neutral"]}
            p[tone] = 0.8
            rows.append(
                {
                    "id": f"NDEMO{i}",
                    "title": f"SIMULATED: {symbol} research example {i + 1}",
                    "description": description,
                    "url": None,
                    "source": "Authored synthetic fixture",
                    "published_at": "2026-12-07T18:00:00+00:00",
                    "retrieved_at": "2026-12-07T18:00:00+00:00",
                    "ticker_relevance": "synthetic_entity",
                    "status": "available",
                    "sentiment": {
                        "status": "available",
                        "label": tone,
                        "score": 0.8,
                        "probabilities": p,
                        "model": "deterministic fixture; not FinBERT",
                    },
                    "simulated": True,
                }
            )
        return rows[:count]
    provider = settings.news_provider
    key_name = "FREENEWSAPI_API_KEY" if provider == "freenewsapi" else "NEWS_API_KEY"
    key = os.getenv(key_name, "").strip()
    if not key:
        return []
    if company_name:
        company_name = re.split(
            r"[,()]|\b(?:Inc|Corp|Corporation|Ltd|Limited|Class)\b",
            company_name,
            maxsplit=1,
            flags=re.I,
        )[0].strip()
        company_name = " ".join(company_name.replace('"', "").split()[:5])[:100]
    aliases = ALIASES.get(symbol, [company_name or symbol])
    query = " OR ".join(f'"{alias}"' for alias in aliases)
    try:
        with httpx.Client(timeout=settings.provider_timeout) as client:
            if provider == "freenewsapi":
                # The list API returns headline metadata only, without original URLs.
                # One request per refresh; do not fan out into per-article detail calls.
                response = client.get(
                    "https://api.freenewsapi.io/v1/news",
                    headers={"x-api-key": key},
                    params={
                        "in_title": aliases[0],
                        "language": "en",
                        "order_by": "recent",
                    },
                )
                response.raise_for_status()
                rows = response.json().get("data", [])
                raw = [
                    {
                        "title": row.get("title"),
                        "source": row.get("publisher"),
                        "publishedAt": row.get("published_at"),
                    }
                    for row in rows[:count]
                ]
            else:
                response = client.get(
                    "https://newsapi.org/v2/everything",
                    headers={"X-Api-Key": key},
                    params={
                        "q": query,
                        "sortBy": "publishedAt",
                        "pageSize": min(count, 20),
                        "language": "en",
                    },
                )
                response.raise_for_status()
                raw = response.json().get("articles", [])
            articles = normalize_articles([raw], symbol, count, company_name)
    except Exception:
        raise RuntimeError("News provider unavailable") from None
    relevant = [a for a in articles if a["ticker_relevance"] == "matched_entity_alias"]
    scores = score_batch([a["title"] + " " + a["description"] for a in relevant])
    for a, score in zip(relevant, scores):
        a["sentiment"] = score
    for a in articles:
        if a["sentiment"] is None:
            a["sentiment"] = {
                "status": "unavailable",
                "reason": "entity_relevance_unverified",
            }
    return articles


def aggregate(symbol, articles):
    scored = [
        a for a in articles if (a.get("sentiment") or {}).get("status") == "available"
    ]
    n = len(scored)
    score = (
        sum(
            a["sentiment"]["probabilities"]["positive"]
            - a["sentiment"]["probabilities"]["negative"]
            for a in scored
        )
        / n
        if n
        else None
    )
    label = (
        ("Positive" if score > 0.2 else "Negative" if score < -0.2 else "Neutral")
        if score is not None
        else "Unavailable"
    )

    def pct(tone):
        return (
            100 * sum(a["sentiment"]["label"] == tone for a in scored) / n
            if n
            else None
        )

    return {
        "ticker": symbol,
        "status": "available"
        if n == len(articles) and n
        else "partial"
        if n
        else "unavailable",
        "overall_label": label,
        "weighted_score": score,
        "bullish_pct": pct("positive"),
        "bearish_pct": pct("negative"),
        "neutral_pct": pct("neutral"),
        "article_count": len(articles),
        "scored_count": n,
        "failed_count": len(articles) - n,
        "coverage": n / len(articles) if articles else 0,
        "articles": articles,
        "simulated": settings.demo,
        "aggregation": "mean(P(positive)-P(negative)); label percentages among successfully scored stories only",
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "window": "latest available provider articles; no fixed historical archive",
        "provider": "synthetic" if settings.demo else settings.news_provider,
        "reason": None
        if n
        else "No scored articles; check provider key, entity relevance, and locally installed FinBERT",
    }


def get_aggregate(symbol, count=10):
    symbol = canonical_symbol(symbol)
    with cache.lock:
        key = f"{symbol}:{count}:{settings.demo}:{settings.news_provider}"
        hit = cache.get(key)
        if hit is not None:
            return hit
        try:
            result = aggregate(symbol, fetch_articles(symbol, count))
        except RuntimeError:
            result = aggregate(symbol, [])
            result["reason"] = "News provider unavailable"
        cache.set(key, result)
        return result
