SHELL := /bin/sh
export UV_CACHE_DIR := $(CURDIR)/.cache/uv
PY := .venv/bin/python
FE := stocksense-ai/frontend
STAMP := $(shell date -u +%Y%m%dT%H%M%SZ)

.PHONY: setup demo test lint build train evaluate benchmark smoke security e2e
setup:
	uv sync --frozen --python 3.11.11
	npm --prefix $(FE) ci --ignore-scripts

demo: setup
	$(PY) scripts/demo.py

test:
	$(PY) -m pytest --cov=stocksense-ai/backend --cov-report=term-missing --cov-report=json --cov-report=xml
	$(PY) scripts/check_coverage.py
	npm --prefix $(FE) test

lint:
	.venv/bin/ruff check .
	.venv/bin/ruff format --check .
	.venv/bin/mypy
	npm --prefix $(FE) run lint -- --max-warnings=0

build:
	npm --prefix $(FE) run build

train:
	PYTHONPATH=stocksense-ai/backend $(PY) stocksense-ai/backend/train_models.py --synthetic --tickers AAPL --output stocksense-ai/evaluation/results/run-$(STAMP) --save

evaluate:
	PYTHONPATH=stocksense-ai/backend $(PY) stocksense-ai/backend/train_models.py --synthetic --tickers AAPL TSLA NVDA MSFT GOOGL AMZN SPY --output stocksense-ai/evaluation/results/run-$(STAMP)

benchmark:
	$(PY) scripts/benchmark.py --output stocksense-ai/evaluation/results/benchmark-$(STAMP).json

smoke:
	$(PY) scripts/smoke_http.py

security:
	$(PY) scripts/scan_secrets.py
	.venv/bin/pip-audit
	npm --prefix $(FE) audit

e2e:
	npm --prefix $(FE) run test:e2e
