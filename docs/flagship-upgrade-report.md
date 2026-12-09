# StockSense AI flagship upgrade report

**Verdict: DEMO-READY / RESEARCH VALIDATION PENDING.** The local application and experiment framework are implemented and verified. This is **not FLAGSHIP-READY** under the full acceptance contract: real-LLM evaluation, human-reviewed news relevance, Docker execution/base-image auditing, hosted CI and clean-machine download timing remain unverified or blocked. No predictive trading edge or profitability is established.

Audit/base SHA: `74f1649948168124fb07e12489aaef7d4abb3142`.

Final tested implementation SHA: `20c383c295ce728fe123d78e22e592fa878d1261`, branch `codex/flagship-upgrade`. Documentation/evidence commits follow this implementation; `git rev-parse HEAD` resolves the delivered branch tip. No remote branch, PR, merge, tag, release or public deployment was created. Work date: 2026-12-08 America/Chicago; machine-readable artifacts retain actual UTC timestamps.

The pasted user request authorized repository implementation; the supplied specification was used as its acceptance contract. The original checkout matched the audited revision. Existing owner databases and models were absent in this fresh clone. Tests and benchmarks used temporary databases/artifacts; live snapshots/model weights were stored only in ignored local data directories.

## Repository inspection and baseline

All91 tracked baseline files were inventoried, all backend modules inspected, and frontend routes/hooks/components and import/dependency usage reviewed. The original application was React19/FastAPI with SQLite, yfinance, FinBERT, XGBoost and Groq/Ollama context injection. There was no Python lock, automated test suite, CI, container setup, root README, tracked trained model or verified model-performance artifact.

| Audit finding | Current-code validation and disposition |
|---|---|
| E01 | Confirmed labels generated after feature row removal and a single80/20 split. Replaced with raw-calendar labels, explicit timestamp joins, purged folds and frozen holdout. |
| E02 | Confirmed implicit feature selection, divergent history/RSI and nominal-price features. Replaced with ordered causal normalized schema, shared indicators and anchored initialization. |
| E03 | Confirmed separate unrestricted pickle loads and positional probabilities. Replaced with JSON versions/checksums/identity/class mapping and bounded loading/cache. |
| E04 | Confirmed uncontrolled background submission/status/cache and inaccurate market-close freshness. Added bounded deduplicated child jobs, durable status, timeout/cancellation and truthful expiry/as-of. |
| E05 | Confirmed late dotenv, deprecated startup and raw errors. Added early bootstrap, validated settings, factory/lifespan and sanitized typed core contracts. |
| E06 | Confirmed neutral-on-scoring-failure. Missing model/text/relevance/provider is now unavailable, with coverage/provenance and diagnostic evaluation. |
| E07 | Confirmed cloud-first fallback, zero substitutes for missing sentiment and prescriptive labels. Added explicit local/cloud selection, structured evidence, narrow verification, bounded SSE and abstention instructions. |
| E08 | Confirmed oversell-as-loss behavior, JSON watchlist and unchecked dependent mutations. Added transactional Decimal FIFO, fees, rollback, SQLite migration/backup and UI edits. |
| E09 | Confirmed duplicate provider/indicator code and unbounded process caches. Centralized market access, timeout-clamped session, validation, bounded coalesced caching and shared transforms. |
| E10 | Confirmed external market calls in health. Split no-network liveness/local readiness and optional cached availability. |
| E11 | Confirmed unpinned Python and inaccurate React README. Added lock, explicit runtime pins, canonical setup and accurate documentation. |
| E12 | Confirmed missing release infrastructure/evidence. Added tests, CI/container configurations, actual experiments, operational checks and documentation; unexecuted external gates remain explicit. |
| E13 | Source confirms context injection rather than agent/vector RAG. Adjacent portfolio/PDF inspection found unsupported StockSense agent/RAG/Streamlit/timing text. At the owner's later request, all external edits were reverted, original PDF hashes verified, and the temporary external worktree/branch removed. Repository claims are corrected; external wording is reference-only and outside current authorization. |

Baseline frontend: build passed; lint failed4 checks. Initial npm install reported18 advisories including1 critical. Initial selected Python pins had9 advisories in3 packages; older optional Torch/Transformers exposed additional findings. Patched final core/optional packages report zero known advisories at the recorded scan time. No original-backend latency/performance baseline existed or was fabricated.

## Requirement-by-requirement status

“Verified” describes the listed implementation/evidence, not an assertion that every broader production requirement is complete. Partial/blocked requirements are not counted as completed release gates.

| ID | Status | Implemented and verified evidence | Remaining acceptance limits |
|---|---|---|---|
| SS-01 | **PARTIAL** | Root canonical README, Python3.11.11/Node22.23.5, pyproject/uv/npm locks, typed settings, early dotenv, factory/lifespan, keyless deterministic providers, Make commands. Fresh local clone with cleared keys and offline warmed caches passed setup/lint/types/tests/build/browser workflows in62.19s. | Docker configured but not run; Linux/clean-machine uncached installation time unmeasured. Ten-minute download target is not asserted. |
| SS-02 | **VERIFIED with data limitations** | Central provider; symbol/resource validation, named multi-index normalization, sort/duplicate/OHLC checks, XNYS holidays/DST/early close, partial-daily-bar exclusion, missing-session policy, source/as-of/stale metadata, shared indicators and immutable snapshot manifests. | US calendar/USD only; retrospective vendor snapshots are not point-in-time vintages or a live feed. Redistribution rights remain an owner decision. Real credentialed NewsAPI use not exercised. |
| SS-03 | **VERIFIED experimental protocol** | Labels before row filtering; prefix/future-mutation/gap/scaler-scope tests; explicit17-feature schema; 3 purged expanding dev folds/frozen20% holdout; majority/persistence/class-prior/logistic/XGB; development-only temperature; grouped ablations; per-class/probabilistic metrics; block intervals and actual seven-ticker reports. | No positive edge requirement is forced. Universe/selection bias, vendor revisions, dependence and block-length sensitivity limit inference; no profitability/backtest claim. |
| SS-04 | **VERIFIED local lifecycle** | Fourteen actual local immutable model versions from7 tickers/2 runs, JSON-only registry/checksums/schema/class mapping, explicit experimental promotion/rollback, bounded version/fingerprint caches, no auto-training GET, disabled-by-default API, bounded queue/dedup, durable statuses, 300s child timeout/termination grace, cooperative cancellation and restart recovery. | Single API process required. No automatic production-quality promotion or signed remote artifact distribution is claimed. Model files remain local/ignored pending redistribution review. |
| SS-05 | **PARTIAL** | Stable article IDs, normalized URL/date/source, conservative aliases/dedup, unavailable-vs-neutral, full scored probabilities, successful-sample denominators, pinned local-only CPU FinBERT, batch/cold/warm measurements and actual PhraseBank diagnostic comparison. | PhraseBank may overlap model training. Genuine human-labeled out-of-domain ticker/news relevance is unavailable; independent generalization and real-news entity quality are not established. |
| SS-06 | **PARTIAL** | Explicit Groq/Ollama adapters without automatic cloud fallback; typed evidence including prediction metadata; no holdings/journal prompts/tools; exact-ID/number/availability checks; bounded roles/history/context/output/concurrency/timeouts; stable SSE, cancellation, provisional/error states and safe source panel. Sixty frozen cases/3 prompt modes/180 mock oracle rows, rubric and heuristic metrics. | Real local Ollama/configured model unavailable; no paid cloud calls authorized or made. Subjective human review and real same-model prompt comparison remain blocked. Mechanical checks are not semantic verification. |
| SS-07 | **VERIFIED declared scope** | Long-only USD Decimal FIFO/fees, explicit cash flow, oversell rejection, full chronological transactional replay after edits/deletes, deterministic same-date order, null unknown valuations, trade-date history, SQLite WAL/busy timeout/indexes/versioning, JSON migration, backup/restore/restart and concurrency tests, bounded API pagination/full CSV export, public-mode denial and bulk confirmation/backup. UI create/read/edit/delete verified, including fractional-value edit regression. | Shorts/multicurrency/TWR unsupported. Legacy REAL-column numeric precision is preserved, not magically repaired. UI shows latest500 trades; API pagination/export cover full ledger. Full host/container disaster recovery unverified. |
| SS-08 | **VERIFIED local/public-demo boundary; audit limits apply** | Core finite typed responses/OpenAPI, sanitized errors/request IDs, explicit origins/hosts, body/symbol/role/period limits, read-only production demo, SQL parameterization, safe React text/links/CSV, no pickle, bounded abuse paths, no-network health, structured logs and aggregate metrics. Dated dependency and historical heuristic-secret scans recorded. | No professional penetration-test/complete secret-detection/security-certification claim. Authenticated public owner mode is not implemented; public journal is disabled. Base OS/container scans and license grant remain pending. |
| SS-09 | **VERIFIED core journeys; broader audit partial** | Existing visual identity/navigation retained; centralized API/error handling, ticker cancellation/protection, experimental forecast provenance/distribution/baseline context, unavailable sentiment, evidence/cancel states, FIFO UI/fees/edit validation, modal focus and reduced-motion support, native copy preserved. Mobile390px dashboard smoke and desktop journeys pass; chart span regression tested and screenshot inspected. | Full WCAG/assistive-technology and cross-browser/mobile-every-page audit not established. Large frontend bundle warning remains. |
| SS-10 | **PARTIAL external execution** | 102 backend tests,15 component/hook contracts,4 Chromium browser journeys,6-module mypy check, Ruff lint/format, 89.37% overall backend line coverage excluding tests, ≥80% individually in13 critical modules. Fresh-clone gates pass. Least-privilege/pinned Actions plus optional bounded noncommercial research workflow configured. | Hosted CI not run because nothing was pushed; Docker/Compose smoke not executed on this host. No hosted-success badge or container verification claim. |
| SS-11 | **VERIFIED local measurements; live/hosted partial** | Repeatable isolated no-network workload:20 measured endpoint requests at concurrency4 after3 warmups; cache/uncached prediction, artifact load, journal mutations, mock chat/first token, training/RSS; actual FinBERT batching. Local request/error/cache/provider-duration/model-age/job/sentiment gauges/counters; runbook/backup/rollback limits documented. | No original-backend speedup baseline, SLA, real-cloud TTFT/cost or socket/proxy/container performance claim. |
| SS-12 | **VERIFIED repository deliverables** | Canonical README, architecture/timeline diagrams, model/data/evaluation/API/deployment/runbook/security/contributing docs, actual artifacts, claim register, release notes and this report. React version and agent/vector/production/performance wording reconciled inside the repository. | External portfolio/résumé edits explicitly withdrawn and reverted. Code/data/model licensing and owner contribution attribution remain owner decisions. |

P2 remains deliberately deferred: billing/multitenancy, distributed services/training, broker execution, agent/vector frameworks, custom LLM fine-tuning and optional backtesting. These were not added to match historical résumé wording.

## ML verification and actual findings

Historical snapshot source: Yahoo Finance via yfinance, fetched2026-12-08, adjusted daily data2015-01-02 through2026-12-07;3,000 raw bars/ticker. Final holdout origins2024-07-31 through2026-12-04,590 samples/ticker. Exact inputs, splits, packages, code/data hashes, predictions and metrics are linked in [evaluation](evaluation.md).

Mean calibrated XGBoost held-out accuracy across tickers: **0.413075**; balanced accuracy **0.354778**; macro F1 **0.319111**; log loss **1.055622**. Accuracy varies roughly0.358–0.515. Priors/logistic remain competitive. Every paired moving-block accuracy-difference interval against majority includes zero. These are negative/mixed research findings, not evidence of profitable prediction.

Initial real holdout evaluation is retained in `real-snapshot-v1`; the frozen replay in `real-snapshot-replay-v2` has identical holdout metrics for every model/ticker, asserted by the summarizer. No selection/threshold/model tuning was changed using holdout. Calibration/ablation results are retained even when worse. Matplotlib figures are rendered from saved metrics with source hashes. Synthetic runs are clearly separated and verify code only.

Local artifact directory contains14 generated model versions; none was automatically promoted for live serving. Demo serves a labeled synthetic class-prior baseline, not a fake trained model or accuracy value.

## NLP and assistant verification

PhraseBank all-agree:2,264 input lines,2,259 unique texts after deduplication,452 diagnostic test examples. Macro F1: majority0.253315, TF-IDF/logistic0.827308, FinBERT0.959317. **Possible fine-tuning overlap prevents an independent-generalization claim.** Patched Torch2.15.0/Transformers5.27.0 replayed the same classifications. CPU batch32 timings were approximately0.40–0.41s versus0.60–0.62s for per-item scoring,3 repetitions; cold load approximately2.98s and452-test inference approximately5.99s. Hardware and RSS are in [sentiment evidence](../stocksense-ai/evaluation/results/sentiment-final-v3.json).

The assistant evaluation contains60 authored synthetic cases across10 categories and180 mock oracle rows. The oracle ignores prompt mode; it is **not** proof that structured prompting improves a real model, nor evidence for200+ evaluated real LLM queries. Exact source/number checks and keyword abstention are explicitly limited. A real local-model availability check outside the socket sandbox still found Ollama/configured model unavailable. Cloud was never called. [Frozen cases/results](../stocksense-ai/evaluation/), [local blocker](../stocksense-ai/evaluation/results/chat-local-availability-v2.json).

## Automated validation

| Command/check | Actual result | Evidence |
|---|---|---|
| `make setup` from fresh local clone, offline warmed caches/cleared keys | Passed;2.38s setup in final run | [Clean checkout](../stocksense-ai/evaluation/results/clean-checkout.json) |
| `make lint test build` on fresh checkout `efd7dd5` (final inference-origin regression separately rerun) | Passed;41.67s combined | [Fresh-clone validation log](../stocksense-ai/evaluation/results/validation/clean-validation.txt) |
| `pytest` | 102 passed; known SciPy/LogisticRegression deprecation warnings retained | [Backend log](../stocksense-ai/evaluation/results/validation/backend-tests.txt) |
| `scripts/check_coverage.py` | All13 selected critical modules≥80%; whole backend89.37%, tests excluded | [Coverage summary](../stocksense-ai/evaluation/results/validation/coverage-summary.json) |
| Ruff lint/format and mypy | Passed;6 typed core-interface modules | [Validation](../stocksense-ai/evaluation/results/validation/) |
| `npm test` on Node22.23.5 |15 passed | [Component log](../stocksense-ai/evaluation/results/validation/frontend-tests.txt) |
| `npm run build` | Passed; ~1.12MB main JS chunk warning remains | [Build log](../stocksense-ai/evaluation/results/validation/frontend-build.txt) |
| Offline Playwright |4 passed; all browser remote requests forbidden, six workflows, CRUD, streaming cancellation, mobile and indicator span | [Browser log](../stocksense-ai/evaluation/results/validation/browser-tests.txt) |
| `uv pip check` | All installed packages compatible | Reproducible command; final local output recorded in validation summary |
| `pip-audit`, including optional sentiment/plotting packages | Zero known advisories at scan time | [Python scan](../stocksense-ai/evaluation/results/security/pip-audit.json) |
| `npm audit` | Zero known advisories at scan time | [Frontend scan](../stocksense-ai/evaluation/results/security/npm-audit.json) |
| Current/full-local-history heuristic secret scan | No selected-format findings; values never printed | [Secret scan](../stocksense-ai/evaluation/results/security/secret-scan.json) |
| Real historical training/evaluation batch |7/7 succeeded, plus exact frozen metric replay | [Price summary](../stocksense-ai/evaluation/results/price-summary.json) |
| Real FinBERT CPU benchmark/evaluation | Completed; diagnostic/training-overlap caveat retained | [Sentiment result](../stocksense-ai/evaluation/results/sentiment-final-v3.json) |
| Real local LLM benchmark | **BLOCKED**, no available configured model | [Availability](../stocksense-ai/evaluation/results/chat-local-availability-v2.json) |
| Docker/Compose and hosted CI | **UNVERIFIED**, not claimed passed | Configurations + manual actions below |

Fresh-clone total **62.19s** includes clone, cached setup, validation/build and browser suite, not an uncached clean-machine download measurement. Earlier cached replays are retained with their exact SHAs/timings. The final screenshot is synthetic-only and visually inspected. Visual review caught an indicator numeric-axis compression defect missed by smoke tests; the axis domain was corrected and a plotted-width assertion now protects it.

## Performance and telemetry

The final isolated benchmark reports zero unexpected errors in its declared workload. Twenty measured requests/endpoint, concurrency4,3 warmups. Cached endpoint p95 examples: quote4.57ms, history6.80ms, indicators29.17ms, sentiment4.01ms, prediction4.86ms, portfolio5.80ms. Uncached demo prediction p95~15.34ms, artifact cold load~5.69ms, mock chat total~167.46ms and direct mock-generator first token~11.05ms. These are in-process synthetic measurements, excluding real socket/proxy/provider latency. [Full benchmark](../stocksense-ai/evaluation/results/benchmark-release-v4.json).

No speedup against an unmeasured original backend is asserted. The workload was reduced to20 iterations after adding market request budgets, so it measures the intended operating range without disabling safeguards. Previous30-sample results remain archived and are not presented as comparative improvements.

Telemetry is local and aggregate: request/error counts/timing logs, bounded cache counters, market fetch totals/errors/duration, cached provider availability, model count/oldest active age, sentiment scoring failures and training states. No external exporter, journal contents, prompts or API keys are included. No production SLA or hosted traffic is asserted.

## Failed commands and corrections retained in the audit trail

- Initial `git clone` failed DNS inside the sandbox; the explicitly authorized public clone succeeded with network access.
- Default uv cache initialization was blocked outside writable roots; an isolated temporary cache resolved it.
- Original frontend lint failed4 checks and npm audit found18 advisories. Lint issues and compatible dependency updates were applied; final checks passed.
- Initial pinned Python and optional older model-runtime audits failed; patched FastAPI/Starlette/dotenv/pytest/Torch/Transformers were locked and rescanned successfully.
- Node22.14 could build but failed the newer test runtime's engine/API needs. The pin moved to22.23.5; complete frozen setup/tests/build were then verified on that pin.
- First local browser server bind was blocked by the sandbox; loopback-only test execution with the necessary permission passed.
- Early synthetic experiments exposed float32 probability-normalization warnings; normalized float64 probabilities fixed them. Old synthetic artifacts remain labeled and superseded by the replay.
- Intermediate Ruff import-order/format issues introduced during implementation were corrected; no lint/test was disabled to conceal a failure.
- A repository-root npm invocation failed because the frontend package lives in its subdirectory; canonical Make commands now use `npm --prefix`.
- The first local LLM availability check ran inside socket restrictions; a subsequent allowed local check independently confirmed the configured service/model unavailable. Neither fell back to cloud.
- Automatic approval review initially rejected external career-file edits. The owner later approved them, then withdrew that approval. All isolated edits were reverted, original PDF hashes verified, and the temporary worktree/branch removed. No external change was committed or published. Only repository-local evidence wording remains.
- The app attachment tool could not attach an ordinary primary clone as a registered linked worktree; this affects sidebar linking only, not repository contents or test results.

## Changed files and deliverables

Core changes: `backend/bootstrap.py`, `config.py`, `schemas.py`, all route modules, `services/{market,cache,symbols,news,chat,evidence,jobs}.py`, `models/{features,evaluation,registry,price_predictor,plotting}.py`, `persistence/{database,ledger}.py`, training CLI and backend tests.

Frontend changes: centralized API/SSE parsing, ticker/chat/prediction cancellation and history handling, explicit synthetic/unavailable/experimental/evidence states, probability/forecast metadata, journal fees/edit/export/accounting, focus/reduced-motion/native-copy behavior, chart date/domain correctness, component tests and offline Playwright journeys. Unused Vite assets and replaced unused cards/meters were removed only after import checks.

Release infrastructure: `pyproject.toml`, `uv.lock`, Node/Python pins, Makefile, Dockerfiles/nginx/Compose, root CI/research workflows, ignored private data, `.env.example`, reproducible snapshot/sentiment/chat/benchmark/secret/coverage/clean-checkout scripts.

Evidence/documentation: JSON/CSV price predictions and per-fold metrics, safe local model versions, Matplotlib calibration figures, diagnostic sentiment results/error hashes, frozen LLM cases/mock contracts, benchmark/security/validation artifacts, synthetic screenshot, README/architecture/model/data/evaluation/API/deployment/runbook/security/contribution/claim/release/report documents.

## Remaining blockers and owner actions

1. Run Docker/Compose build, same-origin smoke/SSE and persistence checks on an installed engine; inspect nonroot volume ownership and scan/pin base OS images before release. Docker configuration alone is not verification.
2. Publish/review the dedicated branch only when desired, then run hosted CI. No hosted pass, badge, merge, release or deployment is currently claimed.
3. Install/configure an available local Ollama model and run the frozen same-model prompt comparison. Review subjective outputs with a real human rubric. Cloud budget/authorization is not inferred and no paid call is required for CI.
4. Supply genuine human ticker/news relevance labels and an appropriately licensed independent sentiment set. PhraseBank diagnostic scores cannot close this gate.
5. Confirm intended code license (MIT proposed only) and redistribution/commercial rights for data, weights and derived public artifacts. No LICENSE was added automatically.
6. Measure uncached clean-machine installation and broader OS/container behavior before advertising the ten-minute setup target. Current cached fresh-clone timing is separately verified.
7. Complete comprehensive assistive-technology/contrast/cross-browser/mobile-page review; current keyboard, focus, reduced-motion and core responsive journeys are tested without a WCAG certification claim.
8. External portfolio/résumé changes are excluded by the owner's latest instruction. They remain original; repository-local [claim evidence](claim-evidence.md) and [reference wording](portfolio-claim-corrections.md) are the extent of this delivery.

## Release gate

- [x] Keyless synthetic demo and core workflows pass from a fresh local checkout using offline warmed caches.
- [x] Temporal leakage/alignment, safe artifact integrity, baseline comparisons and actual historical experiments have evidence.
- [x] Journal accounting, rollback, concurrency, migration, backup/restore, restart and public access denial tests pass.
- [x] Sentiment/assistant missing/provisional/unsupported states and bounded streaming contracts are exercised.
- [x] Local lint/types/tests/build, dependency/heuristic-secret scans and measured synthetic benchmarks pass.
- [x] Claims within the repository distinguish actual market experiments from synthetic/mock behavior and retain negative findings.
- [ ] Independent human-reviewed NLP/news and real LLM quality evaluation completed.
- [ ] Hosted CI and Docker/base-image/runtime smoke verified.
- [ ] All broader required release gates verified, with license/rights/clean-machine decisions resolved.

The implemented project is a reviewable local demo and reproducible experimental platform. It is not declared fully accepted or production/flagship ready while required evidence is missing.
