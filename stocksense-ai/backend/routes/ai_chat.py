import asyncio
import json
import os
import time
from typing import Any, Iterator

import httpx
from fastapi import APIRouter
from fastapi.responses import JSONResponse, StreamingResponse
from groq import Groq
from pydantic import BaseModel, Field

from routes import sentiment, stocks

router = APIRouter()

OLLAMA_CHAT_URL = "http://localhost:11434/api/chat"
OLLAMA_MODEL = "mistral:7b-instruct"
GROQ_MODEL = "llama-3.1-8b-instant"
MAX_HISTORY_MESSAGES = 10

_groq_client: Groq | None = None


def _get_groq() -> Groq:
    global _groq_client
    key = (os.getenv("GROQ_API_KEY") or "").strip()
    if not key:
        raise RuntimeError("GROQ_API_KEY missing")
    if _groq_client is None:
        _groq_client = Groq(api_key=key)
    return _groq_client


_status_cache_at: float = 0.0
_status_cache_payload: dict[str, Any] | None = None
_STATUS_CACHE_TTL = 30.0


def _probe_groq_sync() -> bool:
    try:
        if not (os.getenv("GROQ_API_KEY") or "").strip():
            return False
        client = _get_groq()
        client.chat.completions.create(
            model=GROQ_MODEL,
            messages=[{"role": "user", "content": "."}],
            max_tokens=1,
            temperature=0,
        )
        return True
    except Exception:
        return False


def _probe_ollama_sync() -> bool:
    try:
        r = httpx.get("http://localhost:11434/api/tags", timeout=3.0)
        return r.status_code == 200
    except Exception:
        return False


def _last_series_value(series: list[Any] | None) -> float | None:
    if not series:
        return None
    for v in reversed(series):
        if v is not None:
            try:
                return float(v)
            except (TypeError, ValueError):
                continue
    return None


def _safe_quote(sym: str) -> dict[str, Any] | None:
    try:
        out = stocks.get_quote(sym)
        if isinstance(out, JSONResponse):
            return None
        if isinstance(out, dict):
            return out
    except Exception:
        pass
    return None


def _safe_indicators(sym: str) -> dict[str, Any] | None:
    try:
        out = stocks.get_indicators(sym)
        if isinstance(out, dict):
            return out
    except Exception:
        pass
    return None


def _safe_aggregate(sym: str) -> dict[str, Any] | None:
    try:
        out = sentiment.get_aggregate(sym)
        if isinstance(out, JSONResponse):
            return None
        if isinstance(out, dict):
            return out
    except Exception:
        pass
    return None


def _price_vs_sma(price: float | None, sma: float | None) -> str | None:
    if price is None or sma is None:
        return None
    if price > sma:
        return "above"
    if price < sma:
        return "below"
    return "at"


async def get_stock_context(ticker: str) -> dict[str, Any]:
    """
    Gather quote, indicators, and sentiment for a ticker.
    Each slice is independent; failures become null fields.
    """
    sym = ticker.strip().upper()
    loop = asyncio.get_event_loop()

    quote, ind, agg = await asyncio.gather(
        loop.run_in_executor(None, lambda: _safe_quote(sym)),
        loop.run_in_executor(None, lambda: _safe_indicators(sym)),
        loop.run_in_executor(None, lambda: _safe_aggregate(sym)),
    )

    ctx: dict[str, Any] = {
        "ticker": sym,
        "symbol": sym,
        "current_price": None,
        "percent_change": None,
        "pe_ratio": None,
        "volume": None,
        "fifty_two_week_high": None,
        "fifty_two_week_low": None,
        "rsi": None,
        "macd_signal": None,
        "macd_histogram": None,
        "sma_20": None,
        "sma_50": None,
        "price_vs_sma20": None,
        "price_vs_sma50": None,
        "overall_label": None,
        "weighted_score": None,
        "bullish_pct": None,
        "bearish_pct": None,
    }

    if quote:
        ctx["symbol"] = quote.get("symbol") or sym
        ctx["current_price"] = quote.get("current_price")
        ctx["percent_change"] = quote.get("percent_change")
        ctx["pe_ratio"] = quote.get("pe_ratio")
        ctx["volume"] = quote.get("volume")
        ctx["fifty_two_week_high"] = quote.get("fifty_two_week_high")
        ctx["fifty_two_week_low"] = quote.get("fifty_two_week_low")

    if ind and isinstance(ind.get("series"), dict):
        s = ind["series"]
        rsi = _last_series_value(s.get("rsi"))
        sig = _last_series_value(s.get("macd_signal"))
        hist = _last_series_value(s.get("macd_histogram"))
        sma20 = _last_series_value(s.get("sma_20"))
        sma50 = _last_series_value(s.get("sma_50"))
        ctx["rsi"] = rsi
        ctx["macd_signal"] = sig
        ctx["macd_histogram"] = hist
        ctx["sma_20"] = sma20
        ctx["sma_50"] = sma50
        price = ctx.get("current_price")
        if isinstance(price, (int, float)):
            ctx["price_vs_sma20"] = _price_vs_sma(float(price), sma20)
            ctx["price_vs_sma50"] = _price_vs_sma(float(price), sma50)

    if agg:
        ctx["overall_label"] = agg.get("overall_label")
        ctx["weighted_score"] = agg.get("weighted_score")
        ctx["bullish_pct"] = agg.get("bullish_pct")
        ctx["bearish_pct"] = agg.get("bearish_pct")

    return ctx


def _fmt_pe(pe: Any) -> str:
    if pe is None:
        return "N/A"
    try:
        return f"{float(pe):,.2f}"
    except (TypeError, ValueError):
        return str(pe)


def _rsi_signal(rsi: float | None) -> str:
    if rsi is None:
        return "N/A"
    if rsi > 70:
        return "Overbought — potential pullback risk"
    if rsi < 30:
        return "Oversold — potential bounce opportunity"
    return "Neutral range"


def _fmt_money(x: Any) -> str:
    if x is None:
        return "N/A"
    try:
        return f"${float(x):,.2f}"
    except (TypeError, ValueError):
        return "N/A"


def _fmt_pct_today(x: Any) -> str:
    if x is None:
        return "n/a"
    try:
        return f"{float(x):+.2f}"
    except (TypeError, ValueError):
        return "n/a"


def _fmt_num(x: Any) -> str:
    if x is None:
        return "N/A"
    try:
        if float(x) == int(float(x)):
            return f"{int(float(x)):,}"
        return f"{float(x):,.2f}"
    except (TypeError, ValueError):
        return "N/A"


def build_system_prompt(context: dict[str, Any]) -> str:
    ticker = str(context.get("symbol") or context.get("ticker") or "UNKNOWN").upper()
    price = context.get("current_price")
    pct = context.get("percent_change")
    low = context.get("fifty_two_week_low")
    high = context.get("fifty_two_week_high")
    vol = context.get("volume")
    pe = context.get("pe_ratio")
    rsi = context.get("rsi")
    rsi_s = _rsi_signal(rsi if isinstance(rsi, (int, float)) else None)
    macd_sig = context.get("macd_signal")
    hist = context.get("macd_histogram")
    vs20 = context.get("price_vs_sma20") or "N/A"
    vs50 = context.get("price_vs_sma50") or "N/A"
    label = context.get("overall_label") or "N/A"
    wscore = context.get("weighted_score")
    bull = context.get("bullish_pct")
    bear = context.get("bearish_pct")

    rsi_str = f"{float(rsi):.2f}" if isinstance(rsi, (int, float)) else "N/A"
    macd_str = (
        f"{float(macd_sig):.4f}" if isinstance(macd_sig, (int, float)) else "N/A"
    )
    hist_str = f"{float(hist):.4f}" if isinstance(hist, (int, float)) else "N/A"
    w_str = (
        f"{float(wscore):+.2f}"
        if isinstance(wscore, (int, float))
        else "N/A"
    )
    bull_str = f"{float(bull):.0f}" if isinstance(bull, (int, float)) else "0"
    bear_str = f"{float(bear):.0f}" if isinstance(bear, (int, float)) else "0"

    return f"""You are StockSense AI, an expert stock market research assistant.
You provide clear, data-driven analysis for personal investment research.
Always remind the user that this is not financial advice.

Current Market Context for {ticker}:
- Price: {_fmt_money(price)} ({_fmt_pct_today(pct)}% today)
- 52-Week Range: {_fmt_money(low)} - {_fmt_money(high)}
- Volume: {_fmt_num(vol)}
- P/E Ratio: {_fmt_pe(pe)}

Technical Indicators:
- RSI (14): {rsi_str} — {rsi_s}
- MACD: {macd_str} (histogram: {hist_str})
- Price vs SMA20: {vs20}
- Price vs SMA50: {vs50}

News Sentiment:
- Overall: {label} (score: {w_str})
- Breakdown: {bull_str}% bullish, {bear_str}% bearish

Based on this data, provide thoughtful analysis when asked.
Format responses with clear sections. Keep responses concise but complete.
When making recommendations use: LONG / SHORT / HOLD / WAIT labels.
Always explain your reasoning using the data above."""


class ChatHistoryItem(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    ticker: str
    message: str
    history: list[ChatHistoryItem] = Field(default_factory=list)
    ai_provider: str = "auto"


def _trim_history(history: list[ChatHistoryItem]) -> list[dict[str, str]]:
    out: list[dict[str, str]] = []
    for h in history:
        r = (h.role or "").strip().lower()
        if r not in ("user", "assistant"):
            continue
        c = (h.content or "").strip()
        if not c:
            continue
        out.append({"role": r, "content": c})
    return out[-MAX_HISTORY_MESSAGES:]


def _build_messages(
    system_prompt: str,
    history: list[ChatHistoryItem],
    user_message: str,
) -> list[dict[str, str]]:
    trimmed = _trim_history(history)
    return (
        [{"role": "system", "content": system_prompt}]
        + trimmed
        + [{"role": "user", "content": user_message.strip()}]
    )


def _groq_complete(messages: list[dict[str, str]]) -> str:
    client = _get_groq()
    r = client.chat.completions.create(
        model=GROQ_MODEL,
        messages=messages,
        max_tokens=1024,
        temperature=0.7,
    )
    choice = r.choices[0]
    content = choice.message.content
    if not content:
        return ""
    return content.strip()


def _ollama_complete(messages: list[dict[str, str]]) -> str:
    with httpx.Client(timeout=120.0) as client:
        resp = client.post(
            OLLAMA_CHAT_URL,
            json={
                "model": OLLAMA_MODEL,
                "messages": messages,
                "stream": False,
            },
        )
        resp.raise_for_status()
        data = resp.json()
        msg = data.get("message") or {}
        content = msg.get("content") or ""
        return str(content).strip()


def _sse_groq(messages: list[dict[str, str]]) -> Iterator[str]:
    client = _get_groq()
    stream = client.chat.completions.create(
        model=GROQ_MODEL,
        messages=messages,
        max_tokens=1024,
        temperature=0.7,
        stream=True,
    )
    for chunk in stream:
        if not chunk.choices:
            continue
        delta = chunk.choices[0].delta
        text = (delta.content or "") if delta else ""
        if text:
            yield f"data: {json.dumps({'token': text})}\n\n"
    yield f"data: {json.dumps({'done': True, 'source': 'groq'})}\n\n"


def _sse_ollama(messages: list[dict[str, str]]) -> Iterator[str]:
    with httpx.Client(timeout=120.0) as client:
        with client.stream(
            "POST",
            OLLAMA_CHAT_URL,
            json={
                "model": OLLAMA_MODEL,
                "messages": messages,
                "stream": True,
            },
        ) as resp:
            resp.raise_for_status()
            for line in resp.iter_lines():
                if not line:
                    continue
                try:
                    data = json.loads(line)
                except json.JSONDecodeError:
                    continue
                piece = (data.get("message") or {}).get("content") or ""
                if piece:
                    yield f"data: {json.dumps({'token': piece})}\n\n"
                if data.get("done") is True:
                    break
    yield f"data: {json.dumps({'done': True, 'source': 'ollama'})}\n\n"


def _normalize_provider(raw: str | None) -> str:
    p = (raw or "auto").strip().lower()
    if p in ("auto", "groq", "ollama"):
        return p
    return "auto"


def _stream_sse(
    messages: list[dict[str, str]], ticker: str, provider: str = "auto"
) -> Iterator[str]:
    sym = ticker.strip().upper()
    p = _normalize_provider(provider)

    if p == "groq":
        try:
            logged = False
            for line in _sse_groq(messages):
                if not logged:
                    print(f"Chat: using groq for {sym}")
                    logged = True
                yield line
            return
        except Exception as e:
            print(f"Chat: groq stream failed for {sym}: {e}")
            err = json.dumps({"error": "Groq unavailable. Try again."})
            yield f"data: {err}\n\n"
            yield f"data: {json.dumps({'done': True, 'source': 'none'})}\n\n"
            return

    if p == "ollama":
        try:
            logged = False
            for line in _sse_ollama(messages):
                if not logged:
                    print(f"Chat: using ollama for {sym}")
                    logged = True
                yield line
            return
        except Exception as e:
            print(f"Chat: ollama stream failed for {sym}: {e}")
            err = json.dumps({"error": "Ollama unavailable. Try again."})
            yield f"data: {err}\n\n"
            yield f"data: {json.dumps({'done': True, 'source': 'none'})}\n\n"
            return

    try:
        logged = False
        for line in _sse_groq(messages):
            if not logged:
                print(f"Chat: using groq for {sym}")
                logged = True
            yield line
        return
    except Exception as e:
        print(f"Chat: groq stream failed for {sym}: {e}")
    try:
        logged = False
        for line in _sse_ollama(messages):
            if not logged:
                print(f"Chat: using ollama for {sym}")
                logged = True
            yield line
        return
    except Exception as e:
        print(f"Chat: ollama stream failed for {sym}: {e}")
    err = json.dumps({"error": "AI service unavailable. Try again."})
    yield f"data: {err}\n\n"
    yield f"data: {json.dumps({'done': True, 'source': 'none'})}\n\n"


def _context_used_summary(context: dict[str, Any]) -> dict[str, Any]:
    return {
        "rsi": context.get("rsi"),
        "sentiment_label": context.get("overall_label"),
        "price": context.get("current_price"),
    }


@router.get("/")
def root():
    return {"module": "ai_chat", "status": "ready"}


@router.get("/status")
async def get_ai_status():
    """Groq + Ollama reachability; cached 30s."""
    global _status_cache_at, _status_cache_payload
    now = time.time()
    if (
        _status_cache_payload is not None
        and now - _status_cache_at < _STATUS_CACHE_TTL
    ):
        return _status_cache_payload

    loop = asyncio.get_event_loop()
    groq_ok, ollama_ok = await asyncio.gather(
        loop.run_in_executor(None, _probe_groq_sync),
        loop.run_in_executor(None, _probe_ollama_sync),
    )
    if groq_ok:
        active = "groq"
        model = GROQ_MODEL
    elif ollama_ok:
        active = "ollama"
        model = OLLAMA_MODEL
    else:
        active = "none"
        model = None
    payload = {
        "groq": groq_ok,
        "ollama": ollama_ok,
        "active_service": active,
        "model": model,
    }
    _status_cache_payload = payload
    _status_cache_at = now
    return payload


@router.get("/context/{ticker}")
async def get_context(ticker: str):
    return await get_stock_context(ticker)


@router.post("/message")
async def post_message(body: ChatRequest):
    sym = body.ticker.strip().upper()
    context = await get_stock_context(body.ticker)
    system_prompt = build_system_prompt(context)
    messages = _build_messages(system_prompt, body.history, body.message)

    text: str | None = None
    source: str
    p = _normalize_provider(body.ai_provider)

    if p == "groq":
        try:
            text = await asyncio.to_thread(_groq_complete, messages)
            print(f"Chat: using groq for {sym}")
            source = "groq"
        except Exception as e:
            print(f"Chat: groq failed for {sym}: {e}")
            return JSONResponse(
                status_code=503,
                content={"error": "Groq unavailable. Try again."},
            )
    elif p == "ollama":
        try:
            text = await asyncio.to_thread(_ollama_complete, messages)
            print(f"Chat: using ollama for {sym}")
            source = "ollama"
        except Exception as e:
            print(f"Chat: ollama failed for {sym}: {e}")
            return JSONResponse(
                status_code=503,
                content={"error": "Ollama unavailable. Try again."},
            )
    else:
        try:
            text = await asyncio.to_thread(_groq_complete, messages)
            print(f"Chat: using groq for {sym}")
            source = "groq"
        except Exception as e:
            print(f"Chat: groq failed for {sym}: {e}")
            try:
                text = await asyncio.to_thread(_ollama_complete, messages)
                print(f"Chat: using ollama for {sym}")
                source = "ollama"
            except Exception as e2:
                print(f"Chat: ollama failed for {sym}: {e2}")
                return JSONResponse(
                    status_code=503,
                    content={"error": "AI service unavailable. Try again."},
                )

    return {
        "response": text or "",
        "source": source,
        "ticker": sym,
        "context_used": _context_used_summary(context),
    }


@router.post("/stream")
async def post_stream(body: ChatRequest):
    context = await get_stock_context(body.ticker)
    system_prompt = build_system_prompt(context)
    messages = _build_messages(system_prompt, body.history, body.message)
    sym = body.ticker.strip().upper()

    headers = {
        "Access-Control-Allow-Origin": "http://localhost:5173",
        "Cache-Control": "no-cache",
        "X-Accel-Buffering": "no",
    }

    prov = _normalize_provider(body.ai_provider)

    return StreamingResponse(
        _stream_sse(messages, sym, prov),
        media_type="text/event-stream",
        headers=headers,
    )

