# Architecture and decisions

The React 19/Vite application retains its navy/teal visual identity and existing dashboard, chart, watchlist, journal, chat and settings navigation. FastAPI exposes compatible route prefixes. New implementation boundaries are `services/market.py`, `models/features.py`, `models/evaluation.py`, `models/registry.py`, `services/news.py`, `services/chat.py`, `services/evidence.py`, and `persistence/`.

## Trust boundary and lifecycle

`bootstrap.py` loads backend `.env` and thread limits before settings/model imports. Settings reject wildcard hosts/origins and unsafe production configuration. Default operation is loopback, single process, single owner. Public mode must be a read-only synthetic demo: journal and all training routes are disabled. Authenticated internet-facing owner deployment is not implemented. Operator-configured provider endpoints cannot be changed by request bodies.

The app lifespan migrates SQLite, recovers interrupted jobs, creates bounded training/chat capacity, and closes the executor and provider session. Logs contain generated request IDs, method/status and timings, excluding prompt bodies, journal contents and credentials. `/health/live` has no dependency calls; readiness checks required local SQLite. Optional provider availability is separate and Groq is never probed with billable completions.

## Data and forecast timeline

```mermaid
flowchart LR
  A[Vendor daily OHLCV] --> B[Normalize schema / sort / reject duplicates and invalid bars]
  B --> C[Exclude not-yet-closed XNYS session]
  C --> D[Compute next-session labels on full calendar]
  C --> E[Causal features at origin t]
  D --> F[Join by session and drop missing features/targets]
  E --> F
  F --> G[Purge train targets reaching validation origins]
  G --> H[Walk-forward development / frozen holdout]
  E --> I[Predict from latest completed t only]
  I --> J[Target: next XNYS-session close]
```

All indicators use the same anchored start and definitions. EMA initialization starts at 2015-01-02 for live daily inference, or the fixed fixture origin for demo. Missing sessions are reindexed without filling; missing labels and the unknown final label stay null. Feature windows spanning gaps are invalidated. Never select an older valid feature row as current. Charts display daily technical series within the visible history date range, with price-basis differences labeled.

The price target is an adjusted price return proxy, not execution return or independently verified total return. Retrospective vendor snapshots are not point-in-time vintages. Features use normalized ratios to avoid accidental nominal-price/corporate-action scale leakage, but vendor revisions and selected-universe bias remain limitations.

## Experiments, artifacts and jobs

Three expanding development folds precede a fixed final 20% holdout. Boundaries purge any training label targeting a validation/calibration/holdout origin. Linear preprocessing is train-only; trees do not use a scaler. Temperature calibration uses a separate development tail and cannot change argmax predictions. The final candidate is chosen on development log loss; feature ablations are diagnostics. Class-prior and persistence baselines use information available at forecast origin.

Registry directories are immutable UUID versions containing XGBoost JSON, metadata/config/report and checksums. Promotion atomically replaces a pointer only after validation; experimental promotion needs an explicit flag. No automatic pickle migration or arbitrary Python deserialization is allowed. Loaded models are cached by version; predictions use version, complete dataset fingerprint, symbol and mode, with explicit expiry. SHA checksums establish integrity within the trusted directory, not cryptographic authenticity against an attacker controlling the filesystem.

A bounded local thread controller runs training in a child Python process with a 300-second timeout and up to 5 seconds for termination. It deduplicates ticker jobs and holds at most configured admitted jobs; status memory retains 128 entries while disk history remains owner-managed. Cancellation is cooperative at 0.1-second polling granularity; queued requests stop when their slot runs. Shutdown waits for admitted jobs within those child limits. Restart marks running/queued jobs failed. Training never promotes automatically. Multiple API workers are unsupported because admission/caches are process-local.

## Research grounding and NLP

News normalizes stable IDs, safe source URLs, publication/retrieval time and entity relevance. Alias relevance is a conservative heuristic, not a human-labeled classifier. Unknown entity relevance and model failures are unavailable. Equal-weight aggregate tone is mean(P(positive)−P(negative)); label percentages use successfully scored stories only. Tone is separate from market direction. FinBERT is CPU, pinned revision, local-files-only, bounded batched scoring.

The assistant bundles market, indicators, prediction metadata and permitted news titles as typed evidence. No journal/holdings enter prompts. Auto uses local Ollama; Groq is explicitly selected, with no automatic fallback. Context/history/output, concurrent requests and streaming duration are bounded. SSE emits metadata, provisional deltas, and exactly one completion or error. Abort closes the provider stream. The UI excludes failed/partial replies from future authoritative history and separates ticker histories.

Citation/number checks verify IDs, availability and exact numbers/units in a deliberately limited rubric. They do not establish semantic factuality, comprehensive citation coverage, derived calculations or correct interpretation. Uncited prose is unverified. Prompt boundaries and read-only capability restrictions reduce injection risk; no tool execution or trading capability exists.

## Persistence decisions

SQLite WAL with busy timeout and `BEGIN IMMEDIATE` is appropriate for a local single owner. Every create/edit/delete replays chronological long-only USD FIFO using Decimal; oversells roll back the transaction. Buy fees enter basis, sell fees reduce realized proceeds. The watchlist migrates transactionally from JSON, preserving the original and backing up legacy SQLite. Missing historical prices produce null valuations, not zero. Portfolio chart values are positions on trade dates, not a time-weighted return series.

SQLite/local CPU/context injection meet demonstrated needs. No distributed service, vector database, agent framework, brokerage, broker execution, LangGraph or FAISS is justified by these evaluations.
