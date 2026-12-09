"""Derive tables and paired temporal uncertainty from saved predictions, never invent results."""

import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "stocksense-ai/evaluation/results"
DIR = BASE / "real-snapshot-replay-v2"
rows = []
all_metrics = {}
paired = []
for symbol in ["AAPL", "TSLA", "NVDA", "MSFT", "GOOGL", "AMZN", "SPY"]:
    report = json.loads((DIR / f"{symbol}-evaluation.json").read_text())
    original = json.loads(
        (BASE / "real-snapshot-v1" / f"{symbol}-evaluation.json").read_text()
    )
    scores = report["holdout"]["metrics"]
    assert scores == original["holdout"]["metrics"], (
        "Reproducibility mismatch; inspect before publishing"
    )
    predictions = pd.read_csv(DIR / f"{symbol}-predictions.csv")
    model = predictions[predictions.model == "xgboost_calibrated"].sort_values(
        "session"
    )
    prior = predictions[predictions.model == "majority"].sort_values("session")
    assert model.session.tolist() == prior.session.tolist()
    cols = ["p_down", "p_sideways", "p_up"]
    y = model.target.to_numpy()
    difference = (model[cols].to_numpy().argmax(axis=1) == y).astype(float) - (
        prior[cols].to_numpy().argmax(axis=1) == y
    ).astype(float)
    rng = np.random.default_rng(42)
    n = len(y)
    block = 20
    sampled = []
    for _ in range(1000):
        starts = rng.integers(0, n - block + 1, int(np.ceil(n / block)))
        ix = np.concatenate([np.arange(s, s + block) for s in starts])[:n]
        sampled.append(float(difference[ix].mean()))
    interval = np.quantile(sampled, [0.025, 0.975]).tolist()
    paired.append(
        {
            "symbol": symbol,
            "accuracy_difference_vs_majority": float(difference.mean()),
            "moving_block_95": interval,
            "block_sessions": block,
            "replicates": 1000,
            "seed": 42,
            "interpretation": "descriptive paired interval; no cross-ticker independence or predictive-edge claim",
        }
    )
    rows.append(
        {
            "symbol": symbol,
            "samples": scores["majority"]["samples"],
            "selected_on_development": report["selected_on_development"],
            "start": report["holdout"]["start"],
            "end": report["holdout"]["end"],
            "metrics": {
                name: {
                    k: v
                    for k, v in metric.items()
                    if k
                    in [
                        "accuracy",
                        "balanced_accuracy",
                        "macro_f1",
                        "log_loss",
                        "brier_multiclass_sum",
                        "accuracy_block_bootstrap_95",
                    ]
                }
                for name, metric in scores.items()
            },
        }
    )
    for name, m in scores.items():
        all_metrics.setdefault(name, []).append(m)
aggregate = {
    name: {
        metric: float(np.mean([m[metric] for m in metrics]))
        for metric in [
            "accuracy",
            "balanced_accuracy",
            "macro_f1",
            "log_loss",
            "brier_multiclass_sum",
        ]
    }
    for name, metrics in all_metrics.items()
}
summary = {
    "kind": "actual historical snapshot evaluation, fixed selected-survivor universe; experimental",
    "tickers": rows,
    "macro_average_across_tickers": aggregate,
    "paired_accuracy_difference_intervals": paired,
    "replay_equals_original_holdout_metrics": True,
    "limitations": [
        "Retrospective adjusted snapshots, not point-in-time vintages",
        "Seven surviving large liquid symbols selected in advance; survivorship/selection bias",
        "Correlated ticker observations; no IID cross-ticker significance",
        "No transaction costs, execution, returns, profitability or trading edge evaluated",
        "Replayed identical holdout for code provenance; no holdout-based tuning or selection change",
    ],
}
(BASE / "price-summary.json").write_text(
    json.dumps(summary, indent=2, allow_nan=False) + "\n"
)
lines = [
    "# Measured evaluation results",
    "",
    "Price task: next XNYS-session adjusted close return; UP > +0.5%, DOWN < −0.5%, inclusive middle SIDEWAYS. Labels on full raw sessions before feature filtering. Fixed 2015-01-02–2026-12-07 vendor snapshot. Final holdout: 2024-07-31–2026-12-04 (last two raw sessions exclude unknown target/warmup boundaries according to saved report). Exact actual bounds below and in JSON take precedence.",
    "",
    "| Ticker | Holdout samples | Majority accuracy | Logistic accuracy | XGBoost accuracy | Calibrated XGB log loss | Class-prior log loss | Dev selection |",
    "|---|---:|---:|---:|---:|---:|---:|---|",
]
for row in rows:
    m = row["metrics"]
    lines.append(
        f"| {row['symbol']} | {row['samples']} | {m['majority']['accuracy']:.3f} | {m['logistic']['accuracy']:.3f} | {m['xgboost']['accuracy']:.3f} | {m['xgboost_calibrated']['log_loss']:.3f} | {m['class_prior']['log_loss']:.3f} | {row['selected_on_development']} |"
    )
lines += [
    "",
    "The saved holdout ends "
    + rows[0]["end"]
    + ". No predictive edge, profit or statistical superiority is established. Temperature scaling changes probabilities, not argmax direction. Logistic regression and priors remain competitive. Model outputs are experimental.",
    "",
    "## Protocol and uncertainty",
    "",
    "Freeze final 20% chronological holdout; three expanding development folds; purge labels whose target timestamp reaches validation/calibration/holdout origins. Each tree fit reserves final 20% of its training segment for development-only temperature fitting, purging that boundary too. Scaler is fit only within the logistic training fold. XGBoost: 80 trees, depth 3, learning rate 0.05, row/column sampling 0.8, seed 42, one worker. Candidate selection uses mean development log loss over logistic/raw XGB/calibrated XGB/class-prior only. Ablations are diagnostic and not selected using holdout.",
    "",
    "Individual accuracy intervals use 200 moving-block replicates; paired XGB-minus-majority intervals use 1,000. Blocks are 20 sessions (about one month); intervals are descriptive and block-length sensitivity has not been established. Tickers are correlated; do not treat pooled rows as independent evidence. All paired intervals include zero in this run.",
    "",
    "## Calibration and ablations",
    "",
    "| Model/group | Mean accuracy | Mean macro F1 | Mean log loss | Mean summed multiclass Brier |",
    "|---|---:|---:|---:|---:|",
]
for name, m in aggregate.items():
    lines.append(
        f"| {name} | {m['accuracy']:.3f} | {m['macro_f1']:.3f} | {m['log_loss']:.3f} | {m['brier_multiclass_sum']:.3f} |"
    )
lines += [
    "",
    "Per-ticker/fold class support, confusion matrices, precision/recall/F1, calibration bins, confidence coverage and error distributions are in [JSON reports](../stocksense-ai/evaluation/results/real-snapshot-replay-v2/) and per-session probabilities in CSV. SVG reliability plots are generated from actual bins. [Machine summary](../stocksense-ai/evaluation/results/price-summary.json) contains paired intervals. All models use identical evaluation timestamps.",
    "",
    "## Reproduction and replay",
    "",
    "Use `scripts/fetch_market_snapshot.py` once to create a local fixed-date manifest/CSV snapshot; then `backend/train_models.py --csv-dir ... --tickers AAPL TSLA NVDA MSFT GOOGL AMZN SPY --output <new-dir>`. See the root README. Vendor revisions can change future fetches. Preserve your checksummed raw snapshot privately for exact replay.",
    "",
    "`real-snapshot-v1` was the initial declared holdout evaluation. `real-snapshot-replay-v2` replays the frozen protocol after recording code/provenance. The summarizer asserts identical holdout metrics for every model/ticker. No tuning or model selection was changed based on holdout. `synthetic-v1` initially exposed float32 probability normalization warnings; `synthetic-replay-v2` verifies normalized probabilities. Synthetic metrics establish software behavior only.",
    "",
    "## Sentiment",
    "",
    "Financial PhraseBank all-agree contains 2,264 lines; exact duplicate text removal leaves 2,259. A seeded stratified 80/20 diagnostic split evaluates 452 examples. FinBERT was fine-tuned on PhraseBank; exact membership is unknown. This is potentially overlapping in-domain evaluation, not independent generalization.",
    "",
    "Actual macro F1: majority 0.2533, TF-IDF/logistic 0.8273, FinBERT 0.9593. Full per-class metrics, confusion matrices, error text hashes and CPU measurements: [sentiment-final-v3.json](../stocksense-ai/evaluation/results/sentiment-final-v3.json). V1 preceded security upgrades; v2/v3 verify the same classification metrics on patched Torch/Transformers. No real-news relevance/human annotation claim is made.",
    "",
    "## Research assistant",
    "",
    "60 authored synthetic cases cover ten categories. Three prompt modes yield 180 mock oracle rows, explicitly not real LLM evaluations. [Frozen cases](../stocksense-ai/evaluation/chat-cases-v1.json), [mock contracts](../stocksense-ai/evaluation/results/chat-contract-final-v2.json), and [real local availability check](../stocksense-ai/evaluation/results/chat-local-availability-v2.json). Ollama/configured model unavailable; cloud was never called. Subjective labels and semantic factuality await human review. Keyword abstention and exact-number checks cannot establish semantic correctness.",
    "",
    "## Operations",
    "",
    "[Offline benchmark](../stocksense-ai/evaluation/results/benchmark-release-v4.json) uses isolated temporary state and forbids network. Twenty measured requests per endpoint at concurrency four after three warmups. It excludes real socket/proxy/provider latency and makes no before/after improvement or SLA claim. See the runbook for remaining container/hosted-CI verification.",
]
# Derive date text accurately from the saved protocol rather than assuming the last bar.
lines[2] = lines[2].replace(
    "2024-07-31–2026-12-04 (last two raw sessions exclude unknown target/warmup boundaries according to saved report)",
    rows[0]["start"]
    + "–"
    + rows[0]["end"]
    + " (the final raw session has no known next-session target)",
)
(ROOT / "docs/evaluation.md").write_text("\n".join(lines) + "\n")
print(
    json.dumps(
        {
            "reproducibility_equal": True,
            "paired_intervals_all_include_zero": all(
                p["moving_block_95"][0] <= 0 <= p["moving_block_95"][1] for p in paired
            ),
            "macro": aggregate["xgboost_calibrated"],
        }
    )
)
