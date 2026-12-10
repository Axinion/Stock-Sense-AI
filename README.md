# StockSense AI

A local financial research dashboard with causal time-series experiments, financial sentiment, an evidence-grounded research assistant, and a transactional practice journal. React **19**, FastAPI, SQLite, XGBoost, scikit-learn, optional CPU FinBERT, and Groq/Ollama adapters.

**Status: DEMO-READY / RESEARCH VALIDATION PENDING.** This is experimental personal research software. No predictive trading edge, production deployment, investment return, or semantic LLM factuality is established. [Completion report](docs/flagship-upgrade-report.md) records remaining gates.

![Synthetic offline demonstration](docs/assets/offline-demo.png)

## Start the keyless demo

Supported reference setup: macOS arm64 or Linux x86_64, Python 3.11.11, Node **22.23.5**, npm and GNU Make, [uv](https://docs.astral.sh/uv/). On macOS, XGBoost needs `brew install libomp`; on Debian/Ubuntu install `libgomp1`. Windows uses WSL2. Allow roughly 2 GB free storage for a basic environment and more for optional model weights. GPU is not required.

```sh
cd /path/to/upgraded/Stock-Sense-AI
# Use the delivered codex/flagship-upgrade checkout.
# nvm users: nvm install && nvm use
make demo
```

These commands require this upgraded checkout; the remote default branch has not been changed or pushed. Open **http://127.0.0.1:5173**. Ctrl+C stops both servers. `make demo` installs the locked dependencies, then runs locally. Installation needs network access once; **demo runtime needs no keys, provider calls, model downloads or external fonts**. Use `make setup` followed by `.venv/bin/python scripts/demo.py` for subsequent offline starts. A fresh local clone passed cached offline setup, lint/types, tests/build and browser flows in62.19s. This does not establish uncached clean-machine download time.

Search AAPL, open Chart, inspect simulated probabilities and news, ask chat for a “price summary,” add a watchlist ticker, then add a practice BUY in Journal. All synthetic outputs are marked. Demo inputs are fixed seeded XNYS sessions ending 2026-12-07; no synthetic result represents market performance. Practice records persist in `stocksense-ai/backend/data/demo/`, separately from live owner data. Browser settings remain in localStorage.

## Verified behavior and results

- Shared causal features, labels aligned before row filtering, completed-session forecast origins, purged expanding folds, frozen holdout, baseline comparisons, calibration, ablations and temporal uncertainty intervals.
- Seven actual historical snapshot evaluations: AAPL, TSLA, NVDA, MSFT, GOOGL, AMZN, SPY. The calibrated XGBoost mean accuracy is **0.4131** and mean balanced accuracy **0.3548** across tickers. Baselines remain competitive; all paired accuracy-difference intervals against majority include zero. [Full results and limitations](docs/evaluation.md).
- FinBERT diagnostic macro F1 **0.9593**, TF-IDF/logistic **0.8273**, on 452 PhraseBank examples. **Potential training overlap prevents an independent generalization claim.** Human-labeled real-news relevance remains pending.
- Versioned JSON model registry, checksums, explicit experimental promotion, bounded cached inference and training jobs with cancellation, restart recovery and child-process timeout.
- Structured research evidence, explicit cloud selection, no automatic cloud fallback, bounded streaming, provisional/failed response states and narrow mechanical citation/number checks. **60 authored cases and 180 mock rows are not real LLM benchmark results.**
- Long-only USD FIFO journal with Decimal calculations, fees, oversell rejection, transactional edit/delete replay, SQLite watchlist migration and CSV formula neutralization.
- Automated backend/component/browser validation and measured offline benchmarks. See the report for exact counts and commands; no hosted-CI badge is claimed.

## Architecture

```mermaid
flowchart LR
  UI[React dashboard] --> API[FastAPI local boundary]
  API --> M[Bounded market provider]
  M --> S[Synthetic fixtures or Yahoo snapshots]
  API --> F[Shared causal features]
  F --> R[JSON model registry]
  CLI[Explicit training CLI] --> W[Purged evaluation and baselines]
  W --> R
  API --> E[Typed evidence and checks]
  E --> L[Selected Ollama or Groq / demo mock]
  API --> J[Transactional SQLite FIFO journal]
```

## Development commands

```sh
make setup
make lint test build
# Download the browser once:
cd stocksense-ai/frontend && npx playwright install chromium && cd ../..
make e2e
make evaluate             # synthetic software checks; new timestamped output directory
make benchmark            # isolated synthetic workload, no network
make security             # advisory queries need network; scan results are time-dependent
```

Core code coverage has an 80% per-module gate; tests and command wrappers do not count toward it. `make test` also reports whole-backend coverage, including the training CLI. [CI](.github/workflows/ci.yml) has lint, types, tests, browser, dependency/secret scans and container smoke jobs. Hosted execution and container smoke are still unverified locally because no Docker engine is installed and no branch was pushed.

## Market movers and company news

Open **Movers** in the sidebar for top-five gainers/losers, separate pre-market and regular sessions, liquidity filters and recent company-news context. Live snapshots use an unofficial no-key scanner with unknown delay; provider dates, coverage and errors are explicit. Possible catalysts are headline topics, not confirmed causes. [Free sources, limits and behavior](docs/free-market-data.md).

## Local Model Manager

Open **Model Manager** in the sidebar or **Model setup & status** on a chart. Inspect saved versions, chronological evaluation reports and calibration, enable local training, then activate a candidate explicitly only if research screening passes. Weak/stale predictions abstain. Private prospective forecasts are recorded before their target opens and can be scored after the close. [Policy and tracking details](docs/model-card.md#local-model-manager-and-activation-screening).

## News opportunities

Open **News opportunities** for up to five bullish and five bearish catalysts from recent company news. AlphAI supplies ticker-specific interpretations and original source links when `ALPHAI_API_KEY` is configured privately; a conservative public-news fallback works without a key. Scores are experimental, not probabilities. Inspect evidence, change the 24–72-hour window, and check observed price reactions on demand. [Setup, scoring and coverage](docs/free-market-data.md#news-opportunities).

## Switch demo mode on or off

Open **Settings → Market Data → Demo mode**. On uses synthetic fixtures; off uses external market providers with delayed completed daily closes (not real-time quotes). The selection is saved in this browser and switching reloads the app to discard old charts/chat. Missing live data is never replaced with synthetic data. Public instances lock demo mode on.

Each request carries its selected mode, so simultaneous tabs cannot change another request's data source. The startup mode retains its configured data directory; the alternate mode stores its separate journal/watchlist/artifacts under `demo/` or `market/` within that directory. Training in the alternate mode is disabled; use the local CLI. No journal records are transferred between modes. News and AI in market mode require the corresponding configured providers.

## Live research and model reproduction

Copy `stocksense-ai/backend/.env.example` to `.env` in that same backend directory. Leave keys empty unless using the corresponding provider. Live mode never substitutes demo fixtures. Run `.venv/bin/uvicorn main:app --app-dir stocksense-ai/backend --host 127.0.0.1 --port 8000`, then `npm --prefix stocksense-ai/frontend run dev -- --host 127.0.0.1`. Start one API worker only.

Use US-listed USD symbols, BRK-B, and ^GSPC/^DJI/^IXIC indices. The canonical validator accepts suffix syntax for safe storage, but the USD/XNYS market adapter rejects exchange suffixes. Non-US calendars, currencies and short positions are unsupported. Price quotes are delayed completed unadjusted closes; ML/charts use split/dividend adjusted retrospective snapshots. No real-time feed is claimed.

For a no-key historical experiment, first review [data rights and provenance](docs/data-card.md). Raw vendor data and downloaded weights stay ignored:

```sh
.venv/bin/python scripts/fetch_market_snapshot.py \
  --output stocksense-ai/backend/data/datasets/my-snapshot \
  --acknowledge-personal-research
.venv/bin/python stocksense-ai/backend/train_models.py \
  --csv-dir stocksense-ai/backend/data/datasets/my-snapshot \
  --source 'Yahoo Finance via yfinance, personal research snapshot' \
  --tickers AAPL TSLA NVDA MSFT GOOGL AMZN SPY \
  --output stocksense-ai/evaluation/results/my-experiment --save
```

This uses fixed 2015-01-02–2026-12-08 exclusive dates. Re-fetches may differ; retain the immutable checksum manifest and raw CSV privately. Training fails nonzero if any requested ticker fails. Legacy pickle files are never loaded: retrain from authorized data. Training does **not** automatically promote experimental models. [Model card and promotion commands](docs/model-card.md).

Optional sentiment installation and explicit preparation:

```sh
uv sync --frozen --extra sentiment --python 3.11.11
.venv/bin/python scripts/prepare_sentiment.py --acknowledge-noncommercial-research
.venv/bin/python scripts/evaluate_sentiment.py \
  --output stocksense-ai/evaluation/results/my-sentiment.json
```

FinBERT loads the pinned, already-cached revision on CPU; unavailable model/news is shown as unavailable. NewsAPI terms, access tiers and key limits apply. Selecting **Groq** explicitly sends chat history and public research evidence to its cloud API and may incur charges. Auto means local Ollama only. No cloud API was invoked for this upgrade. Ollama setup and network notes: [deployment](docs/deployment.md).

## Documentation

[Architecture](docs/architecture.md) · [Model card](docs/model-card.md) · [Data card](docs/data-card.md) · [Evaluation](docs/evaluation.md) · [API](docs/api.md) · [Runbook](docs/runbook.md) · [Security](SECURITY.md) · [Claims](docs/claim-evidence.md) · [Upgrade report](docs/flagship-upgrade-report.md).

No code license has been granted by this change. MIT is proposed for owner review; upstream data/model terms remain separate. Do not redistribute vendor data or model weights based on this repository's documentation.

### FreeNewsAPI.io

Set `STOCKSENSE_NEWS_PROVIDER=freenewsapi` and `FREENEWSAPI_API_KEY` in the private backend `.env`, then restart the backend. `NEWS_API_KEY` remains reserved for NewsAPI.org. FreeNewsAPI uses title-only search and returns lightweight headlines/publisher/date metadata; original links and article bodies are not included by its list endpoint. StockSense makes one list request per uncached query and does not fetch full article details. Sentiment requires locally installed FinBERT. Groq chat requires demo mode off and **Groq Only** selected in Settings.
