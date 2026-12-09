# Measured evaluation results

Price task: next XNYS-session adjusted close return; UP > +0.5%, DOWN < −0.5%, inclusive middle SIDEWAYS. Labels on full raw sessions before feature filtering. Fixed 2015-01-02–2026-12-07 vendor snapshot. Final holdout: 2024-07-31 00:00:00–2026-12-04 00:00:00 (the final raw session has no known next-session target). Exact actual bounds below and in JSON take precedence.

| Ticker | Holdout samples | Majority accuracy | Logistic accuracy | XGBoost accuracy | Calibrated XGB log loss | Class-prior log loss | Dev selection |
|---|---:|---:|---:|---:|---:|---:|---|
| AAPL | 590 | 0.363 | 0.358 | 0.371 | 1.095 | 1.098 | class_prior |
| TSLA | 590 | 0.424 | 0.431 | 0.434 | 1.019 | 1.009 | class_prior |
| NVDA | 590 | 0.441 | 0.447 | 0.441 | 1.021 | 1.024 | class_prior |
| MSFT | 590 | 0.356 | 0.380 | 0.358 | 1.092 | 1.101 | xgboost_calibrated |
| GOOGL | 590 | 0.407 | 0.381 | 0.380 | 1.084 | 1.094 | xgboost_calibrated |
| AMZN | 590 | 0.388 | 0.393 | 0.393 | 1.077 | 1.081 | xgboost_calibrated |
| SPY | 590 | 0.503 | 0.532 | 0.515 | 1.003 | 1.029 | xgboost_calibrated |

The saved holdout ends 2026-12-04 00:00:00. No predictive edge, profit or statistical superiority is established. Temperature scaling changes probabilities, not argmax direction. Logistic regression and priors remain competitive. Model outputs are experimental.

## Protocol and uncertainty

Freeze final 20% chronological holdout; three expanding development folds; purge labels whose target timestamp reaches validation/calibration/holdout origins. Each tree fit reserves final 20% of its training segment for development-only temperature fitting, purging that boundary too. Scaler is fit only within the logistic training fold. XGBoost: 80 trees, depth 3, learning rate 0.05, row/column sampling 0.8, seed 42, one worker. Candidate selection uses mean development log loss over logistic/raw XGB/calibrated XGB/class-prior only. Ablations are diagnostic and not selected using holdout.

Individual accuracy intervals use 200 moving-block replicates; paired XGB-minus-majority intervals use 1,000. Blocks are 20 sessions (about one month); intervals are descriptive and block-length sensitivity has not been established. Tickers are correlated; do not treat pooled rows as independent evidence. All paired intervals include zero in this run.

## Calibration and ablations

| Model/group | Mean accuracy | Mean macro F1 | Mean log loss | Mean summed multiclass Brier |
|---|---:|---:|---:|---:|
| majority | 0.412 | 0.194 | 21.207 | 1.177 |
| class_prior | 0.412 | 0.194 | 1.062 | 0.644 |
| persistence | 0.361 | 0.333 | 23.049 | 1.279 |
| logistic | 0.417 | 0.312 | 1.057 | 0.640 |
| xgboost | 0.413 | 0.319 | 1.061 | 0.644 |
| xgboost_calibrated | 0.413 | 0.319 | 1.056 | 0.640 |
| ablation_returns | 0.409 | 0.322 | 1.063 | 0.645 |
| ablation_technical | 0.402 | 0.322 | 1.065 | 0.647 |
| ablation_volume_volatility | 0.424 | 0.309 | 1.060 | 0.642 |

Per-ticker/fold class support, confusion matrices, precision/recall/F1, calibration bins, confidence coverage and error distributions are in [JSON reports](../stocksense-ai/evaluation/results/real-snapshot-replay-v2/) and per-session probabilities in CSV. [Matplotlib reliability figures](../stocksense-ai/evaluation/results/calibration-plots-final/) are rendered from frozen actual bins, with source JSON hashes; the original run SVGs are retained for provenance. [Machine summary](../stocksense-ai/evaluation/results/price-summary.json) contains paired intervals. All models use identical evaluation timestamps.

## Reproduction and replay

Use `scripts/fetch_market_snapshot.py` once to create a local fixed-date manifest/CSV snapshot; then `backend/train_models.py --csv-dir ... --tickers AAPL TSLA NVDA MSFT GOOGL AMZN SPY --output <new-dir>`. See the root README. Vendor revisions can change future fetches. Preserve your checksummed raw snapshot privately for exact replay.

`real-snapshot-v1` was the initial declared holdout evaluation. `real-snapshot-replay-v2` replays the frozen protocol after recording code/provenance. The summarizer asserts identical holdout metrics for every model/ticker. No tuning or model selection was changed based on holdout. `synthetic-v1` initially exposed float32 probability normalization warnings; `synthetic-replay-v2` verifies normalized probabilities. Synthetic metrics establish software behavior only.

## Sentiment

Financial PhraseBank all-agree contains 2,264 lines; exact duplicate text removal leaves 2,259. A seeded stratified 80/20 diagnostic split evaluates 452 examples. FinBERT was fine-tuned on PhraseBank; exact membership is unknown. This is potentially overlapping in-domain evaluation, not independent generalization.

Actual macro F1: majority 0.2533, TF-IDF/logistic 0.8273, FinBERT 0.9593. Full per-class metrics, confusion matrices, error text hashes and CPU measurements: [sentiment-final-v3.json](../stocksense-ai/evaluation/results/sentiment-final-v3.json). V1 preceded security upgrades; v2/v3 verify the same classification metrics on patched Torch/Transformers. No real-news relevance/human annotation claim is made.

## Research assistant

60 authored synthetic cases cover ten categories. Three prompt modes yield 180 mock oracle rows, explicitly not real LLM evaluations. [Frozen cases](../stocksense-ai/evaluation/chat-cases-v1.json), [mock contracts](../stocksense-ai/evaluation/results/chat-contract-final-v2.json), and [real local availability check](../stocksense-ai/evaluation/results/chat-local-availability-v2.json). Ollama/configured model unavailable; cloud was never called. Subjective labels and semantic factuality await human review. Keyword abstention and exact-number checks cannot establish semantic correctness.

## Operations

[Offline benchmark](../stocksense-ai/evaluation/results/benchmark-release-v4.json) uses isolated temporary state and forbids network. Twenty measured requests per endpoint at concurrency four after three warmups. It excludes real socket/proxy/provider latency and makes no before/after improvement or SLA claim. See the runbook for remaining container/hosted-CI verification.
