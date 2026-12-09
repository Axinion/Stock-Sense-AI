FROM ghcr.io/astral-sh/uv:0.11.8 AS uv
FROM python:3.11.11-slim-bookworm
COPY --from=uv /uv /usr/local/bin/uv
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-editable
COPY stocksense-ai/backend ./stocksense-ai/backend
RUN useradd --uid 10001 --create-home appuser && mkdir /data && chown appuser:appuser /data
USER 10001
ENV PATH="/app/.venv/bin:$PATH" STOCKSENSE_DATA_DIR=/data PYTHONDONTWRITEBYTECODE=1
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health/ready',timeout=3)"
CMD ["uvicorn", "main:app", "--app-dir", "stocksense-ai/backend", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-access-log"]
