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
