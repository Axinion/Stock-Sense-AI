import asyncio
import json
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from runtime import settings
from schemas import ChatCompletion
from services.chat import (
    choose_provider,
    context,
    deltas,
    final_payload,
    messages_for,
    status,
)
from services.symbols import Symbol

router = APIRouter()


class ChatHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    ticker: Symbol
    message: str = Field(min_length=1, max_length=4000)
    history: list[ChatHistoryItem] = Field(default_factory=list, max_length=10)
    ai_provider: Literal["auto", "groq", "ollama"] = "auto"


async def acquire(request):
    try:
        await asyncio.wait_for(request.app.state.chat_slots.acquire(), 0.05)
    except TimeoutError:
        raise HTTPException(429, "Research assistant busy; retry later") from None


@router.get("/")
def root():
    return {"module": "ai_chat", "status": "ready"}


@router.get("/status")
async def get_ai_status():
    return await status()


@router.get("/context/{ticker}")
async def get_context(ticker: Symbol, request: Request):
    await acquire(request)
    try:
        async with asyncio.timeout(settings.chat_timeout):
            ctx, _ = await context(ticker)
            return ctx
    finally:
        request.app.state.chat_slots.release()


@router.post("/message", response_model=ChatCompletion)
async def post_message(body: ChatRequest, request: Request):
    await acquire(request)
    try:
        async with asyncio.timeout(settings.chat_timeout):
            provider = choose_provider(body.ai_provider)
            ctx, evidence = await context(body.ticker)
            messages = messages_for(evidence, body.history, body.message)
            text = ""
            async for piece in deltas(provider, messages, evidence, body.message):
                text += piece
                if len(text) > 32768:
                    raise ValueError("Output bound exceeded")
            return final_payload(text, provider, body.ticker, evidence, ctx)
    except Exception:
        request.app.state.metrics["chat_failures"] += 1
        raise HTTPException(
            503,
            "Research provider unavailable or timed out; no provider fallback occurred",
        ) from None
    finally:
        request.app.state.chat_slots.release()


def sse(event, payload):
    # Include type in data for parsers that ignore the SSE event field.
    return f"event: {event}\ndata: {json.dumps({'type': event, **payload}, allow_nan=False)}\n\n"


@router.post("/stream")
async def post_stream(body: ChatRequest, request: Request):
    await acquire(request)

    async def generate():
        try:
            async with asyncio.timeout(settings.chat_timeout):
                provider = choose_provider(body.ai_provider)
                ctx, evidence = await context(body.ticker)
                yield sse(
                    "metadata",
                    {
                        "source": provider,
                        "model": "deterministic mock"
                        if settings.demo
                        else settings.groq_model
                        if provider == "groq"
                        else settings.ollama_model,
                        "evidence": [e.model_dump() for e in evidence],
                        "partial": ctx["partial"],
                        "simulated": settings.demo,
                        "verification": "provisional until completion",
                    },
                )
                text = ""
                async for piece in deltas(
                    provider,
                    messages_for(evidence, body.history, body.message),
                    evidence,
                    body.message,
                ):
                    if await request.is_disconnected():
                        return
                    text += piece
                    if len(text) > 32768:
                        raise ValueError("Output bound exceeded")
                    yield sse("delta", {"token": piece})
                result = final_payload(text, provider, body.ticker, evidence, ctx)
                yield sse("completion", {"done": True, **result})
        except asyncio.CancelledError:
            request.app.state.metrics["chat_cancellations"] += 1
            raise
        except Exception:
            request.app.state.metrics["chat_failures"] += 1
            yield sse(
                "error",
                {
                    "error": "Research provider unavailable, malformed, or timed out; partial text is unverified",
                    "code": "PROVIDER_UNAVAILABLE",
                },
            )
        finally:
            request.app.state.chat_slots.release()

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
