# Model cards

## Price direction (experimental)

Intended use: personal educational experiments after completed US daily closes. Not suitable for financial execution, personalized investment advice, expected-return estimation or profit claims.

Labels: next expected XNYS-session adjusted close return; −1 DOWN below −0.5%, 0 SIDEWAYS in inclusive [−0.5%,+0.5%], +1 UP above +0.5%. Stored model classes 0/1/2 explicitly map DOWN/SIDEWAYS/UP. Unknown labels remain null. Missing expected sessions invalidate adjacent labels. Threshold/horizon are fixed, not tuned on holdout.

Features (`causal-ratios-v2`, float64, ordered allowlist): returns 1/5/10/20 sessions; high-low/close; close-open/open; price/SMA20−1, price/SMA50−1; RSI; MACD/close and histogram/close; Bollinger percent/width; volume ratio/z-score; ATR/close; annualized 20-session volatility. RSI uses alpha=1/14 exponentially weighted averages with pandas recursive initialization and 14 observations; positive gain/zero loss →100, flat→50. This is Wilder-style smoothing, not a claimed exact textbook SMA-seeded implementation. SMA warmup is full window; Bollinger sample standard deviation, ATR rolling14 simple mean. Flat Bollinger percent=0.5; constant volume z-score=0, all-zero volume ratios unavailable.

Training: XGBoost 80 trees/depth3/learning rate0.05/subsample0.8/column sampling0.8/seed42/one thread. Compare majority, class prior, previous observed direction and standardized logistic regression. Tail20% of each development fit segment is calibration data; earlier fit targets are purged. Temperature is bounded [0.25,5], learned from calibration log loss. No sentiment is a price feature.

[Measured results](evaluation.md) and [machine summary](../stocksense-ai/evaluation/results/price-summary.json) include counts, fixed dates, class support, folds, baseline comparisons, calibrated probabilities, confusion/error metrics and descriptive uncertainty. Real snapshot holdout accuracy is mixed; no predictive edge is established. Calibration alone leaves predicted classes unchanged. Selection/survivorship bias, correlated symbols, vendor snapshot revisions and limited regime coverage remain. No backtest, slippage, fees, transaction-cost return or portfolio trading performance was evaluated.

## Artifact operations

Training CLI `--save` writes immutable JSON artifacts but does not promote. Serving also checks that recursive-indicator history starts at the same session as the training manifest and uses the recorded threshold/horizon. Custom-origin CSV experiments may be evaluated but are refused for incompatible live inference. Legacy `.pkl` files remain ignored and are never loaded. Keep them for owner-led archival; retrain from the original authorized data rather than deserialize untrusted objects.

Inspect a generated metadata version, then explicitly promote/rollback a trusted version:

```sh
PYTHONPATH=stocksense-ai/backend .venv/bin/python -c \
  'from models.registry import promote; promote("AAPL", "REPLACE_WITH_32_HEX_VERSION", allow_experimental=True)'
```

`allow_experimental=True` is an explicit local research decision, not an accuracy gate or endorsement. All generated models remain experimental; no automatic production-validated state is assigned. Rollback promotes a previous complete version using the same integrity checks. Interrupted staging writes leave the current pointer unchanged. Do not manually edit checksums/pointers to bypass schema failures.

## FinBERT

Model: ProsusAI/finbert revision `4556d13015211d73dccd3fdd39d39232506f3e43`; verified config label mapping, CPU default, tokenizer maximum512 and batch8. Local-cache-only request-time loading; preparation is a separate explicit download command. Current weights card declares noncommercial restrictions; pinned historical metadata lacked license text. No redistribution right is inferred.

PhraseBank diagnostic test: 452 examples, possible overlap with model fine-tuning. Macro F1 0.9593 versus TF-IDF/logistic0.8273 and majority0.2533. These results do not validate out-of-domain ticker relevance or news generalization. Five duplicate texts removed before the diagnostic split. Errors are recorded as text hashes with expected/predicted labels; no vendor/model data is committed. Confidence is model probability, not a calibrated guarantee.

## Assistant

Groq/Ollama are external models configured by operator; provider/model appears with the response. Deterministic mock chat is not an LLM. No autonomous tools or private holdings are used. Narrow mechanical verification does not validate semantic correctness. Sixty authored synthetic cases await human subjective review. A real local LLM run is blocked by unavailable Ollama/model; no cloud benchmark or 200+ evaluated-query claim is supported.

## Local Model Manager and activation screening

Open `/models` or **Model setup & status** on a chart. The page lists up to 50 saved versions for a selected ticker, checksum/schema compatibility, training time, immutable data manifest, three chronological development folds, held-out baseline comparisons, and confidence reliability bins. All artifacts and controls are private; demo mode is read-only. Training and activation are separate.

**Enable local training** changes a process-local setting; restart restores the operator's configured default. The server must start in market mode to train. **Train new candidate** retrieves an adjusted history snapshot into an immutable private UUID directory and queues a bounded local training job. Stale histories are rejected. Successful training saves a new version without changing `current.json`. Explicit activation checks the exact version again; deactivation removes only the active pointer and retains saved artifacts. No current AAPL version was activated as part of this implementation.

The `research-readiness-v1` web activation policy requires a real-data artifact with a complete purged-expanding report, at least three development folds with chronological boundaries, better calibrated-XGBoost log loss than class priors on average and in two folds, at least 200 held-out samples, improved held-out log loss, at least two percentage points of accuracy above the majority baseline, and expected confidence calibration error no greater than 0.10. These fixed screening thresholds are operational heuristics, not a significance test or profitability validation. Repeatedly selecting models using the same holdout invalidates its independence. Existing CLI experimental promotion remains available, but inference still applies readiness and abstention checks.

`research-abstention-v1` returns `prediction=INSUFFICIENT_EVIDENCE` and explicit reasons if screening fails, source data is stale, the target session has opened, the maximum class probability is below 0.60, or the leading probability margin is below 0.10. Probabilities remain available as research diagnostics. These cutoffs do not establish a tradable edge.

## Prospective forecast log

Private market inference records fresh forecasts and weak-evidence abstentions in `data/forecasts.db` only before the target session opens. The first snapshot per ticker/version/origin/target is immutable and survives process restarts. Stale, public/demo, and already-started target forecasts are never recorded as prospective observations. Only requests actually made are recorded: there is no scheduled collection or scoring while the app is closed.

**Score completed sessions** resolves pending records only after the target close and only when both origin and target close exist. Outcomes use adjusted vendor close-to-close returns and the stored model threshold, with a documented floating point tolerance at the boundary. Scored outcomes retain their source and are not overwritten by subsequent data revisions. The latest 100 records show issued accuracy, coverage including abstentions, multiclass Brier score, target dates and model versions. Aggregate results span model versions, overlap in market exposure, and are not independent trading trials. Retrieving snapshots again can contain retrospective corporate-action adjustments.
