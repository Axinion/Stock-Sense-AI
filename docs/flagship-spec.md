# StockSense AI — Flagship Upgrade Specification

Repository: https://github.com/Axinion/Stock-Sense-AI  
Audit date: 2026-12-08  
Inspected main commit: `74f1649948168124fb07e12489aaef7d4abb3142` (2026-04-14).  
Application root: `stocksense-ai/`.  
Scope: AI/ML engineering, financial time-series experimentation, grounded LLM systems, full-stack reliability and reproducibility. Personal research software, not an automated trading system or investment adviser.

## 1. Evidence and constraints

Static GitHub inspection only; no application, training, benchmark, security exploit, or deployment was executed. Revalidate findings against the working checkout before changing code. No repository modifications were made by this audit.

| ID | Observed evidence at audited revision | Required resolution |
|---|---|---|
| E01 | `backend/models/price_predictor.py`: single chronological 80/20 split; labels generated after feature rows are dropped; scaler fitted on train; only accuracy persisted. | Correct target alignment, purge split boundaries, implement walk-forward evaluation and baselines. |
| E02 | Same file: `_feature_columns` excludes only OHLCV, `auto_adjust=False`, inference uses six months versus training five years; RSI divides by zero-loss replaced with NaN. | Explicit feature schema, corporate-action policy, causal parity, indicator edge cases. |
| E03 | Same file: pickle model and scaler files written separately and loaded on each prediction; class probabilities assumed positional. | Safe versioned artifacts, atomic promotion, explicit class mapping, cached loading. |
| E04 | `backend/routes/prediction.py`: POST training submits to two-worker thread executor; process-local status/cache; no visible duplicate-job guard or bounded submission queue; cache TTL one hour described as valid until close. | Bounded controlled jobs, locking, lifecycle, truthful freshness. |
| E05 | `backend/main.py`: generic exception handler returns exception string/type; CORS fixed to localhost:5173; deprecated startup event. | Typed settings, sanitized errors, lifespan, explicit deployment security. |
| E06 | `backend/routes/sentiment.py`: errors in sentiment scoring return neutral with zero confidence; NewsAPI fetch, deduplication, FinBERT, aggregate cache exist. | Distinguish unavailable from neutral; verify aggregation, provenance, entity relevance and model evaluation. |
| E07 | `backend/routes/ai_chat.py` (prior inspection of same project): concurrent quote/indicator/sentiment context fetch, Groq/Ollama SSE, prompt construction, last-ten-message history; absent context can appear as zero sentiment percentages; prompt requests LONG/SHORT/HOLD/WAIT labels. | Grounding, evidence IDs, missing-data handling, bounded streaming, remove prescriptive trading labels. |
| E08 | `backend/routes/journal.py`: SQLite WAL, trade CRUD, portfolio/P&L/history, JSON watchlist and in-memory caches, bulk delete routes. | Verify accounting semantics, transaction/concurrency safety, backup and access control. |
| E09 | `backend/routes/stocks.py`: yfinance and process-local caching, separate RSI/MACD calculations. | Centralize provider and indicators; validation, timestamps, timeout/cache semantics. |
| E10 | `backend/routes/health.py`: remote yfinance check, database and model count checks. | Separate liveness, readiness and optional dependency status. |
| E11 | Backend requirements unpinned; frontend package-lock present, scripts only dev/build/lint/preview. README says React 18 but package declares React 19; README exists under nested project only. | Locked environment, tests, accurate root documentation. |
| E12 | Complete tree shows no test suite, Docker/Compose, root README, LICENSE, CI workflow, model evaluation artifacts or tracked trained models; GitHub Actions returned zero runs. | Add missing release infrastructure and evidence. |
| E13 | Earlier résumé describes LangGraph, FAISS/hybrid RAG, Streamlit, Docker and 200+ evaluated queries. Inspected implementation is React/FastAPI with Groq/Ollama context injection, not demonstrated hybrid document RAG or multi-agent orchestration. | Correct public claims; do not add frameworks merely to match old wording. |

Audit references: https://github.com/Axinion/Stock-Sense-AI/tree/74f1649948168124fb07e12489aaef7d4abb3142/stocksense-ai ; https://github.com/Axinion/Stock-Sense-AI/actions . Findings beyond observed evidence are requirements or verification tasks, not asserted defects.

## 2. Scope and implementation order

P0 = release blocker; P1 = required flagship enhancement; P2 = optional only after acceptance. Complete P0 then P1. Preserve existing React UI, FastAPI routes, journal, charts, watchlist, sentiment and provider choices where compatible. Prefer incremental modules over rewrite. Use SQLite and local CPU as baseline; no mandatory paid services, GPU, Kubernetes, microservices, Kafka, vector database or agent framework. Do not implement brokerage execution, personalized trade recommendations, or claims of profit. Work on a dedicated branch; do not deploy, merge, delete user data, push credentials or call billable services without authorization.

## 3. P0 — Reproducibility and architecture (SS-01)

- Add root README pointing to application, one canonical setup path and correct relative commands. Document Python/Node supported versions, OS requirements, storage paths, env variables and provider costs/limits.
- Introduce `pyproject.toml` or equivalent direct dependency manifest plus reproducible lock/constraints; separate runtime, ML, test/dev extras when practical. Remove unused dependencies only after import audit (e.g. LightGBM if unused). Use `npm ci`; retain lockfile; pin Node and Python; run dependency consistency checks.
- Introduce validated settings for data directory, demo mode, provider endpoints/model IDs, timeouts, cache limits, allowed origins, training limits, environment and log level. Load `.env` before settings-dependent imports. No secrets in frontend or logs. Update `.env.example` with safe defaults.
- Introduce app factory/lifespan; initialize DB/migrations, model registry and executor; clean shutdown. Keep routes thin; separate market provider, sentiment service, prediction/feature service, chat provider/grounding service, journal repository and shared schemas.
- Add Dockerfiles (nonroot, health check, pinned base versions, multi-stage frontend build), `.dockerignore`, Compose with persistent data volume and same-origin reverse proxy or documented CORS. Keep Ollama optional; document host/container networking. No secrets in images/build args. Default bind loopback or explicit local-only setup.
- Add offline demo profile with deterministic synthetic or redistribution-cleared OHLCV, article fixtures, journal fixtures, demo-trained model or clearly labeled baseline, deterministic mock chat. No network/model downloads/keys for smoke tests; visually mark every simulated output and never silently substitute for live data.
- Provide canonical commands (Makefile or scripts) for setup, demo, train, evaluate, test, lint, build, benchmark. Document fresh clone to usable demo target <=10 minutes on specified reference hardware, measured not assumed.

Acceptance: clean clone starts demo with one documented command; no API keys or network calls at runtime in demo; all six main workflows work; local persistence survives restart; production profile never uses mock data silently.

## 4. P0 — Market data and temporal integrity (SS-02)

- Centralize yfinance calls behind provider interface used by stocks, prediction, sentiment entity resolution and journal. Mock interface for tests. Explicit timeout, bounded retries with jitter for transient errors, rate-limit handling, request coalescing, bounded TTL/LRU caches, stale-if-error only when marked. Avoid retrying invalid symbols.
- Validate and canonicalize ticker consistently across routes, DB and artifact paths. Support documented symbols including e.g. BRK-B, exchange suffixes and indices only if intended; reject separators/traversal/control chars and excessive lengths. Validate intervals, periods, counts, date ranges and resource limits.
- Normalize provider multi-index columns by explicit ticker/field names; reject ambiguous frames. Sort unique timestamps; validate OHLCV finite values, positive prices, nonnegative volume, OHLC relationships, missing bars, timezone and exchange. Never forward fill future labels; define gap handling and exchange-session calendar. Distinguish trading sessions from calendar dates.
- Choose and document adjusted vs unadjusted series, split/dividend treatment, price-return vs total-return target, currency and source. Avoid retrospective corporate-action information leakage; disclose point-in-time limitations of historical vendor snapshots. Keep execution/accounting price basis distinct from ML series.
- Only predict using completed bars; define forecast origin (after completed daily close), target next trading-session close, as-of timestamp, target session, retrieved timestamp and freshness. Exclude partial live bar and handle holidays/DST. Do not label delayed data real-time.
- Shared indicator implementation for display and training; define RSI variant (Wilder or rolling), zero loss=100 when gains positive, flat series=50 by chosen documented convention; consistent MACD/SMA/ATR/Bollinger definitions and warm-up. Replace infinities; report missing features, never silently use old last-valid row as current.
- Persist immutable input dataset manifest: source, symbol universe, start/end, retrieval time, timezone, adjustment policy, checksum, row counts and quality issues. Use fixed dates, not moving `5y` for reproducible evaluations. Do not commit restricted vendor data; fixture licensing and attribution documented.

Acceptance: deterministic offline tests for multi-index data, duplicates, out-of-order bars, invalid OHLC, splits, empty data, market holidays, partial bars, flat/increasing/decreasing price series, stale cache and provider outage. Training and display indicators agree where same definition applies.

## 5. P0 — Correct the ML experiment (SS-03)

### 5.1 Target and feature correctness

- Existing three-class target: next-session return > +0.5% UP, < -0.5% DOWN, inclusive middle SIDEWAYS. Make threshold/horizon config explicit and frozen before test evaluation. Compute labels on validated full session-indexed raw price series BEFORE dropping feature rows; join features/labels by timestamp. Reject labels spanning missing expected sessions unless explicitly designed otherwise. Last unknown label remains null.
- Use explicit ordered allowlist of features with version and dtype; do not accidentally ingest `Adj Close`, future fields, target, metadata or columns added by provider. Prefer normalized returns/ratios over raw nominal prices where justified. Document feature definitions and lookback.
- Ensure causal rolling windows; no centered rolling, backfill or fit on future data. Training and inference share exact feature transform, adjustment policy and warmup history (EMA initialization can differ with truncated lookback). Test prefix invariance: appending future rows cannot alter past feature values.
- Handle insufficient observations, missing classes, nonfinite values and invalid thresholds with actionable errors. Map model `classes_` explicitly to label names; do not assume all three classes present or order. Either reject unsupported training folds or implement/document compatible mapping and metrics.

### 5.2 Evaluation protocol

- Freeze final chronological holdout before tuning; use expanding or rolling walk-forward folds on development period (e.g. 3–5 folds where data supports it). Purge training labels whose target timestamp overlaps validation/test feature period; embargo if appropriate for overlapping horizons. Fit scaler, imputation, feature selection, balancing and calibrator only within training/development folds. XGBoost does not generally require scaling; remove scaler for tree model if validated, use train-only scaler in linear model pipeline.
- Compare same timestamps, same target definition, same ticker universe and data across majority-class (training distribution only), persistence/previous observed direction, logistic regression and XGBoost. Optional lightGBM only if justified. Include probabilistic class-prior baseline for log loss/Brier. Freeze selection using dev metrics; evaluate holdout once per declared protocol; document any later exploratory evaluation.
- Report per ticker/fold and aggregate: sample counts, class support, confusion matrix, accuracy, balanced accuracy, macro F1, per-class precision/recall/F1, multiclass log loss and Brier score where probabilities valid, calibration/reliability plots, confidence coverage. Report failures and missing classes explicitly. Use uncertainty intervals appropriate for temporally dependent observations (block bootstrap with justified block length, not IID row resampling). Document dependence across tickers; no misleading significance.
- Evaluate available original seven ticker universe (AAPL, TSLA, NVDA, MSFT, GOOGL, AMZN, SPY) if data rights/access permit; state fixed universe and survivorship/selection bias. Minimum meaningful real-data report across multiple tickers and market periods; synthetic fixture results only verify implementation. No fabricated data/metrics. Keep negative outcomes; if no improvement over baseline, show baseline and label model experimental rather than claim predictive edge.
- Include feature ablations (returns vs technical indicators vs volume/volatility), stability across time/ticker and error analysis. Calibration from development predictions only, not holdout. Do not use news sentiment in price model unless point-in-time archived articles, timestamps and incremental value are rigorously validated; current components are separate.
- Save CLI config, git SHA, data hash, seeds, packages, hardware, split boundaries, predictions, metrics JSON/CSV, plots and model card. Batch train command must return nonzero on failed requested jobs or explicit documented partial-success option. Avoid hidden API training as sole reproducibility path.

Acceptance: leakage tests (target alignment with missing feature row, fold boundary, future mutation, scaler fit scope); deterministic fixture training; metric correctness; one reproducible real-data evaluation where authorized, otherwise mark blocked. No required arbitrary accuracy improvement. Model card exposes actual evaluation interval, class distribution, baseline comparison and limitations.

## 6. P0 — Model artifacts and training/inference lifecycle (SS-04)

- Replace unrestricted pickle loads with XGBoost JSON/UBJ plus validated metadata and scaler parameters or another reviewed safe serialization; do not automatically load unknown legacy pickle artifacts. Document retraining/migration. Restrict registry to configured trusted directory and canonical identifiers; verify checksums/schema compatibility.
- Store immutable version directories with feature manifest, label mapping, training config, dataset fingerprint, package versions, metrics and artifact hashes. Stage then atomically promote a complete validated version via manifest/pointer; failed or interrupted training retains last good version. Avoid partial multi-file visibility. No implicit promotion if evaluation gate fails; retain experimental models explicitly labeled.
- Cache loaded model by version with bounded size and thread-safe access; invalidate predictions by ticker, model version, bar timestamp and settings. Include source as-of and exact expiry, not unsupported 'valid until market close'. Expose model age, training date, eval date and forecast horizon; do not equate maximum softmax probability with calibrated confidence.
- Make training an explicit CLI/admin action; if retaining POST route, disabled by default in public demo, authenticated in enabled mode. Bounded queue, deduplicate per ticker/config, concurrency cap, 202/job ID, status states queued/running/succeeded/failed/cancelled, sanitized errors, timestamps, timeout/cancellation semantics and durable status or clearly enforced single-process local mode. Restart recovery marks interrupted jobs. Separate CPU-heavy work from request event loop; document worker model and no unbounded tasks.
- Return appropriate missing/stale/incompatible-model status; no auto training on GET. Update UI polling with backoff, cancellation, terminal states and no fixed 30-second promise. Model promotion/rollback command and manifest integrity tests.

Acceptance: concurrent duplicate requests create one job; queue saturation rejected; interrupted train leaves old version usable; corrupt/untrusted artifact rejected; cache invalidated on model/bar change; probability mapping tested including absent classes.

## 7. P0/P1 — Financial NLP and news evidence (SS-05)

P0:
- Normalize articles with stable evidence ID, canonical URL, publisher, publication/retrieval times, title, permitted snippet, ticker relevance and source status. Deduplicate syndicated/duplicate stories; handle missing/invalid dates as unknown rather than current. Restrict queries to entity aliases where appropriate; ambiguity (e.g. ticker also common word) flagged.
- Separate sentiment labels (positive/negative/neutral tone) from market-direction prediction; if existing UI uses bullish/bearish explain proxy or rename. Score failure/empty text/missing model = unavailable, not neutral. Missing article set must not produce fake zero-percent sentiment. Display sample count, coverage, window, failures and freshness.
- Pin FinBERT model ID/revision and tokenizer; verify label mapping from config, input length/truncation, batch size, device selection and thread-safe lazy loading. CPU default, optional supported device. Avoid unrestricted downloads at request time; distinguish not-ready state. Return full probabilities if available.
- Document aggregation formula, recency/confidence weighting and duplicate handling; avoid treating confidence as magnitude without rationale. Validate bounded scores and consistent percentage denominator. Provider rate limits and partial failures explicit.

P1:
- Evaluate FinBERT on a licensed/public financial sentiment dataset (e.g. Financial PhraseBank if license permits) and a separately annotated small ticker-relevance/news sample if feasible. Verify dataset/version/license, overlap with model training and label mapping; report limitations and sample support. Compare majority and simple lexical or TF-IDF baseline; report macro F1/per-class scores, confusion matrix and failure cases. Do not use weak labels as human truth or fabricate annotations. Use manually labeled out-of-domain set only after genuine review; blocked human work documented.
- Benchmark batched versus per-item inference, cold/warm latency, memory and truncation tradeoffs; record model/hardware and real measurements. Test duplicated news, irrelevant entity, conflicting tones, no data, model failure and timestamp errors.

## 8. P0/P1 — Grounded research assistant (SS-06)

P0:
- Preserve Groq/Ollama adapters; extract provider interface and context builder from route. Explicit provider/model configuration, availability and user-selected mode; do not silently send local-mode data to cloud. Cloud fallback opt-in and disclose what is sent. No secrets, journal records or private holdings in prompt unless explicit design/consent.
- Build typed evidence bundle from market data, indicators, prediction metadata and permitted news snippets. Each item has ID, timestamp, source, unit and availability. Use structured context, not untrusted instructions; quote/document prompt injection boundaries. Treat articles and user messages as data, restrict tools to read-only allowlisted calls. Do not add arbitrary execution or trade tools.
- Prompt requires evidence IDs for numerical/factual claims; backend validates evidence IDs against supplied set, numeric values/units where mechanically checkable, and marks unsupported/unverified content. Distinguish sourced fact, interpretation and uncertainty. Do not promise semantic verification from citation existence alone. Never invent price/news/metrics when missing; abstain or explain partial data. Replace LONG/SHORT/HOLD/WAIT commands with neutral evidence summaries and risk/uncertainty. Keep educational disclaimer; no personalized advice or autonomous trading.
- Bound user message length, history tokens, context size, generated tokens, concurrency and timeouts; validate roles and ticker. Use async provider APIs or bounded thread adapters; handle provider 429/5xx, model unavailable, cancellation, disconnect and malformed chunks. Stable SSE event contract (metadata, delta, completion, error), JSON encoding, no duplicate terminal events, no raw exception leakage. Frontend AbortController, chunk-buffer parsing across boundaries, UTF-8 decoding, cancellation and retry behavior; do not replay partial text as new authoritative response.
- Cache provider health probes with bounded TTL; no expensive external checks on every request. Expose evidence panel with clickable legitimate source links, timestamp, model/provider, partial-data status, and evidence verification state. Sanitize rendering and URLs.

P1:
- Create versioned evaluation set (target 60–100 diverse cases; larger only if justified) with frozen context and expected answer/evidence or abstention. Include numerical lookup, indicator interpretation, source attribution, stale/conflicting/missing data, entity ambiguity, unsupported questions, prompt injection, long context and multi-turn tests. Human review of subjective examples; no invented historical evaluation claims.
- Compare no-context vs current context injection vs structured evidence/verification under same model/settings and queries; mock tests separate from real LLM evaluation. Measure factual/numeric accuracy, citation precision/coverage, unsupported claims, abstention precision/recall, latency TTFT/total, output tokens, provider failures and cost only using documented rates. Report sample sizes, rubric, evaluator limitations and examples of failure. Optional local vs cloud comparison if accessible; no paid API required for CI.
- Retrieval enhancement only if demonstrated need: time/ticker-filtered evidence retrieval over licensed archived documents, simple lexical baseline, optional dense/reranker comparison with retrieval metrics. Do not label fixed context injection as vector RAG, or add LangGraph/FAISS merely to satisfy old résumé. No claims of multi-agent or 200+ queries unless actually implemented/evaluated.

Acceptance: deterministic tests verify source IDs, missing values not converted to zeros, no unauthorized cloud fallback, safe injection handling, malformed SSE/abort/reconnect behavior. Real provider benchmark only if authorized; clearly record unavailable keys/models.

## 9. P0 — Journal and portfolio correctness (SS-07)

- Audit `routes/journal.py` accounting functions; document whether long-only or short positions supported, lot method (FIFO or weighted average), realized/unrealized P&L, fees, currency, cost basis, cash flows and return denominator. If shorting/multi-currency unsupported reject rather than silently compute misleading values.
- Use Decimal or integer minor units where practical, explicit precision/rounding and finite positive quantity/price constraints; validate trade dates, side, fees, symbols, future dates policy. Prevent overselling in long-only mode; updates/deletes must revalidate dependent chronological positions. Stable ordering for same-time trades. Avoid using current price as historic close or silently zeroing missing valuations.
- Unit test known ledger examples: partial sell, multiple buys, full exit, fees, edit/delete, oversell, fractional shares, missing quotes, stale data, holidays, empty portfolio, same timestamp, concurrent mutations. Verify historical series uses only trades and prices available by each date; label P&L vs time-weighted return correctly; no unsupported performance claims.
- Move watchlist JSON to SQLite or implement atomic write/lock; migration preserves existing user data; use unique constraints and transactions. SQLite WAL, busy timeout, context-managed connections, indexes, schema versions, migration/backup/restore tests. Keep single-user deployment explicit; do not pretend local DB is multi-tenant.
- API pagination and bounded filters; deterministic cache invalidation after writes. Protect all mutation/read-sensitive endpoints in public mode or disable journal entirely in public demo. Bulk delete requires explicit confirmation and authenticated authorization, transaction and backup/export path; never execute against real user DB during tests.
- CSV export: neutralize formula injection in text cells; quote fields, preserve numeric units; ensure no unrelated private data exposure.

## 10. P0 — API, security and privacy (SS-08)

- Typed Pydantic request/response contracts, consistent errors (code/message/request_id), proper 400/404/409/429/502/503/504 statuses as applicable; no stack traces or internal filesystem details in responses. Keep compatibility or version/document breaking changes. OpenAPI examples for core routes.
- Explicit local-only trust boundary by default: bind loopback, no permissive credentialed CORS, restrict origins/hosts, validate request body size and symbols. If publicly hosted, use authenticated owner mode or read-only demo; protect training, journal, delete, config and private data. Use standard auth mechanism; no custom insecure credential scheme. CSRF protection for cookie-based auth; configure TLS at proxy.
- Check path traversal (ticker artifact filenames), SQL parameterization, injection, XSS from article/LLM content, unsafe external links, CSV injection, SSRF if provider endpoints configurable. Provider URLs operator-controlled, not arbitrary user input; avoid exposing localhost access through public endpoint. Rate-limit expensive requests; bound caches/queue, request size, pagination and output tokens.
- Separate `/health/live` (no external calls) and `/health/ready` (required local components); optional providers report degraded status independently. Preserve `/health` compatibility. Use sanitized structured logs with correlation IDs, provider latency/status and no tokens, credentials or private journal contents. Document retention and telemetry defaults.
- Dependency and secret scans in CI; audit current and historical tracked files without printing credentials. If secrets found, stop exposure and request rotation; no history rewrite without permission. Document data privacy, third-party model/data terms, usage limits, and limitations. Add `SECURITY.md`; add LICENSE only after owner confirms intended license (propose one, do not assume grant).

Acceptance: automated access-control/validation tests, no secrets or sensitive errors in responses/logs, public demo cannot mutate user data or train, bounded abuse paths. Report actual scan results and residual risks.

## 11. P0/P1 — Frontend readiness (SS-09)

- Preserve existing visual identity; do not prioritize additional animations/pages. Fix correctness and interaction state first. Centralize API client/config and error mapping; consistent loading/empty/stale/degraded states. Cancel in-flight requests on ticker/route changes, prevent stale response overwrite, disable duplicate submits and show actionable retry.
- Prediction card shows forecast origin, target session, horizon, threshold, model version, probability distribution and held-out baseline/metric context. Label unavailable, experimental, uncalibrated and stale data explicitly; avoid certainty or buy/sell cues. Sentiment panel shows source/time/coverage and unavailable state. Chart axes/timezone, currency, period and missing bars correct.
- Chat evidence and provider indicators, accessible status messages, streaming cancel; distinguish actual evidence vs narrative. Sanitize markdown/links; avoid raw HTML rendering. Journal validation matches backend, show realized/unrealized accounting and unknown valuations; confirmation for destructive operations.
- Accessibility: keyboard navigation, visible focus, labels, modal focus trap/escape, reduced-motion support, sufficient contrast, responsive mobile/desktop, screen-reader-friendly chart summaries and status updates. Avoid shortcut conflicts with native copy/editing; audit Ctrl/Cmd+C shortcut. Remove unused duplicate pages/components and template assets only after checking imports and navigation.
- Add Vitest/React Testing Library (or equivalent) for hooks/components, mock network; Playwright E2E on offline demo. Test dashboard, ticker chart, prediction state, news empty/error, chat stream cancel, watchlist CRUD, journal CRUD/export and restart persistence; screenshot only synthetic data. `npm ci`, lint, test, build pass.

## 12. P0 — Automated testing and CI (SS-10)

- Python pytest unit/integration suite; isolated temporary DB and artifact directories; injected time and provider fakes; no production secrets, network or actual user data. Tests for all P0 acceptance conditions above. Include contract tests for OpenAPI and frontend compatibility; test migrations from existing schema and rollback/recovery.
- Ruff lint/format, type checking for core typed interfaces (mypy/pyright), coverage report. Suggested initial gate >=80% line coverage for critical new core modules, justified exclusions; prioritize branches/edge cases over coverage gaming. Frontend lint/test/build and browser smoke. Never disable failing tests to pass CI.
- Add GitHub Actions PR/push pipeline at repository root: install locked dependencies, Python lint/type/test, frontend npm ci/lint/test/build, offline E2E/Compose smoke, secret/dependency scan, upload reports. Use least privilege, pinned trusted actions, timeouts, concurrency cancellation, no secrets on fork PRs. Separate optional manually triggered real-model/live-data benchmarks with explicit budgets and no deployment side effects.
- Document CI invocation and badge only after actual successful run; local pass is not proof of hosted CI. If no permission to run, provide commands and blocked status. No auto-merge/deploy.

## 13. P1 — Performance, observability and operational validation (SS-11)

- Baseline before optimization where feasible; measure after changes on same machine/config. Offline repeatable workload plus separate opt-in live-provider measurement. Record environment, concurrency, warmup, repetitions, p50/p95, error rate, cache hit rate and sample sizes.
- Benchmark quote/history/indicators, sentiment batch, cached and uncached prediction, artifact load, journal reads/writes, chat TTFT/total latency and cancellation, training duration/peak RSS. Separate provider network from internal work. Include CPU/memory bounds and queue saturation. Use lightweight scripts/Locust/k6 only if justified.
- Suggested local engineering budgets (targets, not measured): cached non-LLM endpoints p95 <=250ms at modest documented concurrency, deterministic demo cold start <=60s after install/build, zero unexpected errors in smoke workload. Adjust with rationale and measured environment; live provider latency not under local control. Do not claim SLA without evidence.
- Add structured operational metrics (request counts/duration, error categories, provider status, model age, cache hit/miss, training job queue, sentiment failures); avoid high-cardinality/user-data labels. Optional Prometheus only if useful; local JSON logs/metrics sufficient. Document troubleshooting, backup, rollback and resource limits.
- Optimize only profiled bottlenecks: shared fetch/cache, batching FinBERT, loaded model reuse, bounded concurrent I/O, avoid unnecessary frontend requests. Compare before/after; document tradeoffs, regressions and uncertainty.

## 14. P1 — Portfolio evidence and documentation (SS-12)

- Root README: problem, intended user, verified capabilities, architecture diagram/data flow, screenshots or short reproducible demo, quickstart, feature map, evaluation summary linked to artifacts, limitations, testing and deployment. Correct React version and actual stack. Remove generic Vite starter text where appropriate. No inflated claims of production usage or real-time accuracy.
- `docs/architecture.md`: provider abstraction, data/forecast timeline, ML training vs inference, evidence-grounded chat, persistence and trust boundary. Include concise architecture decisions (SQLite vs services, XGBoost vs baselines, context injection vs retrieval, local vs cloud).
- `docs/model-card.md`, `docs/data-card.md`, `docs/evaluation.md`: model objectives, data rights/provenance, temporal splits, feature list, baseline results, limitations, calibration, risks and reproducibility commands. Sentiment and LLM evaluation separate from price prediction. Include machine-readable result artifacts or permitted reproducible generation instructions.
- `docs/api.md`, `docs/deployment.md`, `docs/runbook.md`, `SECURITY.md`, `CONTRIBUTING.md` as needed. Document public demo vs local owner mode, state persistence, migrations, optional providers, API key handling, outage behavior.
- `docs/claim-evidence.md`: each portfolio/resume statement -> exact code/test/evaluation artifact -> verified/partial/unsupported status. Correct earlier LangGraph/FAISS/Streamlit/Docker/200+ claim; Docker can be claimed only after implementation and verification. Do not describe current project as agentic RAG absent actual evidence. Provide concise suggested résumé bullets based solely on measured results and owner-confirmed contributions.
- Create `docs/flagship-upgrade-report.md` with audit SHA and final SHA, requirement IDs, changed files, commands, actual results, evidence links, blockers, residual risks, manual owner tasks and release verdict. Record failed commands and tests. Add release notes and tag suggestion; no public release without authorization.

## 15. P2 — Explicitly deferred

- Full multi-tenant auth/billing, distributed training, Kafka/Redis/Kubernetes, broker integration, automated orders, more dashboard pages, custom LLM fine-tuning, advanced agent orchestration and multimodal features. Optional backtesting only if separately justified: execution timing, transaction costs, slippage, benchmark, point-in-time universe, leakage and risk metrics; avoid claiming profitability from direction accuracy. No need to implement for flagship acceptance.

## 16. Suggested layout (adapt without needless moves)

```text
README.md
.github/workflows/ci.yml
stocksense-ai/
  backend/
    main.py
    config.py
    routes/
    services/          # market, sentiment, chat, prediction
    models/            # features, labels, train, registry
    persistence/       # journal, migrations
    tests/
    pyproject.toml     # or equivalent locked manifest
  frontend/
    src/
    tests/
    package-lock.json
  evaluation/          # configs, runners, fixtures, permitted results
  benchmarks/
  docs/
  compose.yaml
  Makefile             # or scripts
```

## 17. Execution sequence and acceptance contract

| Stage | Required IDs | Exit evidence |
|---|---|---|
| A | SS-01, initial SS-10 | Locked setup, baseline audit, offline fixtures, smoke tests |
| B | SS-02, SS-03 | Causal features/labels, walk-forward harness, actual baseline report or explicit data blocker |
| C | SS-04, SS-05 P0 | Atomic artifacts, bounded training, robust sentiment and freshness |
| D | SS-06 P0, SS-07, SS-08 | Grounded chat, correct ledger, secure local/public boundary |
| E | SS-09, SS-10 | UI correctness, unit/integration/E2E, build and CI evidence |
| F | SS-05/06 P1, SS-11, SS-12 | Actual NLP/LLM/system evaluations, documentation and claim reconciliation |

Final release gate:
- [ ] All applicable P0 and P1 requirements implemented and verified with evidence; blocked items explicitly listed, not silently waived.
- [ ] Fresh clone keyless demo and all critical workflows pass; no real personal data exposed.
- [ ] Temporal leakage checks and model artifact integrity tests pass.
- [ ] Real historical prediction evaluation and competitive baselines reproducible when data authorized; no synthetic metrics presented as real.
- [ ] Sentiment and chat distinguish missing/stale/unsupported data and demonstrate evaluation evidence.
- [ ] Journal accounting, persistence, access and destructive action tests pass.
- [ ] CI, lint, type checks, test suite, frontend build, container smoke and security scans verified or clearly blocked.
- [ ] Performance results measured, assumptions documented and claims reconciled.
- [ ] No critical unresolved security/data-integrity issues; no unapproved deployment, billing, destructive operations or license grant.

Verdict categories: `FLAGSHIP-READY` only if all applicable required gates have actual evidence; `DEMO-READY / RESEARCH VALIDATION PENDING` if functional but real evaluation blocked; `NOT READY` for unresolved critical integrity/security/reproducibility issues. Proposed architecture, numerical targets and tools are implementation recommendations, not verified current behavior. Owner decisions required: data redistribution rights, license, live API budget, hosting/auth model, access to real historical datasets and subjective human annotation. Do not fabricate or force positive model results.
