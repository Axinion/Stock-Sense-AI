"""Explicit cloud/local adapters and structured, read-only context."""

import asyncio
import json
import os
from typing import AsyncIterator

import httpx
from models.price_predictor import predict
from routes.stocks import get_indicators
from runtime import settings

from services.cache import TTLCache
from services.evidence import Evidence, system_prompt, verify
from services.market import market
from services.news import get_aggregate

status_cache = TTLCache(1, 30)


def attempt(fn):
    try:
        return fn()
    except Exception:
        return None


async def context(symbol):
    q, ind, news, pred = await asyncio.gather(
        asyncio.to_thread(attempt, lambda: market.quote(symbol)),
        asyncio.to_thread(attempt, lambda: get_indicators(symbol, period="6mo")),
        asyncio.to_thread(attempt, lambda: get_aggregate(symbol, 10)),
        asyncio.to_thread(attempt, lambda: predict(symbol)),
    )
    evidence = []
    result = {"ticker": symbol, "symbol": symbol, "simulated": settings.demo}

    def add(id, name, value, unit, data, source=None):
        as_of = data.get("as_of") or data.get("retrieved_at") if data else None
        evidence.append(
            Evidence(
                id=id,
                name=name,
                value=value,
                unit=unit,
                as_of=as_of,
                source=source or (data or {}).get("source", "unavailable"),
                status="stale"
                if value is not None and (data or {}).get("stale")
                else "available"
                if value is not None
                else "unavailable",
            )
        )
        result[name] = value

    for id, name, unit in [
        ("PRICE", "current_price", "USD"),
        ("CHANGE", "percent_change", "percent"),
        ("VOLUME", "volume", "shares"),
        ("HIGH52", "fifty_two_week_high", "USD"),
        ("LOW52", "fifty_two_week_low", "USD"),
        ("PE", "pe_ratio", "ratio"),
    ]:
        add(id, name, (q or {}).get(name), unit, q)
    for id, name, unit in [
        ("RSI", "rsi", "index"),
        ("MACD", "macd_signal", "adjusted USD"),
        ("HIST", "macd_histogram", "adjusted USD"),
        ("SMA20", "sma_20", "adjusted USD"),
        ("SMA50", "sma_50", "adjusted USD"),
    ]:
        series = ((ind or {}).get("series") or {}).get(name) or []
        add(id, name, series[-1] if series else None, unit, ind)
    for id, name, unit in [
        ("TONE", "overall_label", "tone"),
        ("SENT", "weighted_score", "tone difference"),
        ("POSPCT", "bullish_pct", "percent"),
        ("NEGPCT", "bearish_pct", "percent"),
    ]:
        value = (news or {}).get(name) if (news or {}).get("scored_count", 0) else None
        add(id, name, value, unit, news, source="news sentiment aggregate")
    for i, article in enumerate((news or {}).get("articles", [])[:5]):
        evidence.append(
            Evidence(
                id=f"NEWS{i}",
                name="article_title",
                value=article["title"],
                unit=None,
                as_of=article["published_at"],
                source=article["source"],
                url=article["url"],
                status="available" if article["published_at"] else "unavailable",
            )
        )
    add(
        "PRED",
        "experimental_direction",
        (pred or {}).get("prediction"),
        "class",
        pred,
        source="experimental model",
    )
    for id, name, field, unit in [
        ("PMODEL", "prediction_model_version", "model_version", "identifier"),
        ("TARGET", "forecast_target_session", "target_session", "XNYS session"),
        ("PTHRESH", "forecast_threshold", "threshold", "fraction"),
        ("PCAL", "prediction_calibration", "calibration", "method"),
        ("PBACC", "prediction_baseline_accuracy", "baseline_accuracy", "fraction"),
    ]:
        add(
            id,
            name,
            (pred or {}).get(field),
            unit,
            pred,
            source="experimental prediction metadata",
        )
    # Quote is unadjusted and moving averages adjusted; do not directly compare incompatible price bases.
    result.update(
        price_vs_sma20=None,
        price_vs_sma50=None,
        evidence=[e.model_dump() for e in evidence],
        partial=any(e.status != "available" for e in evidence),
        provider_policy="auto uses local Ollama only; selecting Groq explicitly sends this context and chat to cloud",
    )
    return result, evidence


def choose_provider(requested):
    if settings.demo:
        return "demo"
    if requested == "groq":
        if not os.getenv("GROQ_API_KEY", "").strip():
            raise RuntimeError("Cloud provider not configured")
        return "groq"
    return "ollama"


async def status():
    hit = status_cache.get(f"status:{settings.demo}")
    if hit is not None:
        return hit
    ollama = False
    if not settings.demo:
        try:
            async with httpx.AsyncClient(timeout=3) as client:
                response = await client.get(
                    settings.ollama_url.rstrip("/") + "/api/tags"
                )
                response.raise_for_status()
                models = response.json().get("models", [])
                ollama = any(m.get("name") == settings.ollama_model for m in models)
        except Exception:
            pass
    result = {
        "groq": bool(os.getenv("GROQ_API_KEY", "").strip()) and not settings.demo,
        "groq_state": "configuration only; no billable health probe",
        "groq_model": settings.groq_model,
        "ollama": ollama,
        "active_service": "demo" if settings.demo else "ollama" if ollama else "none",
        "model": "deterministic mock"
        if settings.demo
        else settings.ollama_model
        if ollama
        else None,
        "simulated": settings.demo,
        "cloud_fallback": False,
    }
    status_cache.set(f"status:{settings.demo}", result)
    return result


def demo_answer(question, evidence):
    if any(
        word in question.lower()
        for word in ["price", "summary", "summarize", "evidence"]
    ):
        e = next(e for e in evidence if e.id == "PRICE")
        if e.status == "available":
            return f"SIMULATED educational demo. Completed-bar price is ${float(e.value):.2f} [PRICE]. This is a synthetic fixture, not a market observation. Interpretation: this snapshot does not establish future direction. Not financial advice."
    return "SIMULATED educational demo. I cannot establish that claim from the supplied evidence. Ask for a price summary to inspect the synthetic evidence. Not financial advice."


async def deltas(provider, messages, evidence, question) -> AsyncIterator[str]:
    if provider == "demo":
        text = demo_answer(question, evidence)
        for i in range(0, len(text), 16):
            await asyncio.sleep(0.01)
            yield text[i : i + 16]
        return
    if provider == "groq":
        url = "https://api.groq.com/openai/v1/chat/completions"
        headers = {"Authorization": "Bearer " + os.environ["GROQ_API_KEY"]}
        body = {
            "model": settings.groq_model,
            "messages": messages,
            "max_tokens": 1024,
            "temperature": 0,
            "stream": True,
        }
    else:
        url = settings.ollama_url.rstrip("/") + "/api/chat"
        headers = {}
        body = {
            "model": settings.ollama_model,
            "messages": messages,
            "options": {"num_predict": 1024, "temperature": 0},
            "stream": True,
        }
    async with httpx.AsyncClient(
        timeout=httpx.Timeout(settings.chat_timeout, connect=5), follow_redirects=False
    ) as client:
        async with client.stream("POST", url, headers=headers, json=body) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line or line.startswith(":"):
                    continue
                if len(line) > 65536:
                    raise ValueError("Provider chunk too large")
                if provider == "groq":
                    if not line.startswith("data:"):
                        continue
                    raw = line[5:].strip()
                    if raw == "[DONE]":
                        return
                    data = json.loads(raw)
                    choices = data.get("choices", [])
                    piece = (
                        (choices[0].get("delta") or {}).get("content", "")
                        if choices
                        else ""
                    )
                    if piece:
                        yield str(piece)
                else:
                    data = json.loads(line)
                    if data.get("error"):
                        raise RuntimeError("Local model error")
                    piece = (data.get("message") or {}).get("content", "")
                    if piece:
                        yield str(piece)
                    if data.get("done"):
                        return
    raise RuntimeError("Provider ended without terminal event")


def messages_for(evidence, history, question):
    # Bound entire history (characters are conservative and tokenizer-independent).
    trimmed, count = [], 0
    for h in reversed(history[-10:]):
        if count + len(h.content) > 8000:
            break
        trimmed.insert(0, {"role": h.role, "content": h.content})
        count += len(h.content)
    return (
        [{"role": "system", "content": system_prompt(evidence)}]
        + trimmed
        + [{"role": "user", "content": question}]
    )


def final_payload(text, provider, symbol, evidence, ctx):
    return {
        "response": text,
        "source": provider,
        "ticker": symbol,
        "context_used": ctx,
        "evidence": [e.model_dump() for e in evidence],
        "verification": verify(text, evidence),
        "simulated": settings.demo,
    }
