"""Actual CPU sentiment evaluation. No dataset text/weights are redistributed."""

import argparse
import hashlib
import json
import platform
import resource
import sys
import time
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "stocksense-ai/backend"))
import bootstrap  # noqa: F401
import numpy as np
from config import settings
from services.news import MODEL_ID, ensure_finbert, score_batch
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        parser.error("Immutable output exists; choose a new path")
    directory = settings.data_dir / "sentiment-dataset"
    manifest = json.loads((directory / "manifest.json").read_text())
    with zipfile.ZipFile(directory / "FinancialPhraseBank-v1.0.zip") as archive:
        name = next(
            n for n in archive.namelist() if n.endswith("Sentences_AllAgree.txt")
        )
        lines = archive.read(name).decode("latin-1").splitlines()
    unique = {}
    for line in lines:
        text, label = line.rsplit("@", 1)
        unique[text.strip()] = label.strip()
    texts = np.array(list(unique))
    labels = np.array(list(unique.values()))
    train, test = train_test_split(
        np.arange(len(texts)), test_size=0.2, stratify=labels, random_state=42
    )
    order = ["negative", "neutral", "positive"]
    results = {}

    def report(pred):
        return {
            "macro_f1": float(
                f1_score(labels[test], pred, labels=order, average="macro")
            ),
            "per_class": classification_report(
                labels[test], pred, labels=order, output_dict=True, zero_division=0
            ),
            "confusion_matrix": confusion_matrix(
                labels[test], pred, labels=order
            ).tolist(),
        }

    majority = max(order, key=lambda x: sum(labels[train] == x))
    results["majority"] = report([majority] * len(test))
    baseline = make_pipeline(
        TfidfVectorizer(ngram_range=(1, 2), min_df=2),
        LogisticRegression(max_iter=1000, random_state=42),
    )
    baseline.fit(texts[train], labels[train])
    results["tfidf_logistic"] = report(baseline.predict(texts[test]))
    started = time.perf_counter()
    ensure_finbert()
    cold = time.perf_counter() - started
    started = time.perf_counter()
    scored = score_batch(texts[test].tolist())
    duration = time.perf_counter() - started
    if any(s["status"] != "available" for s in scored):
        raise RuntimeError(
            "FinBERT unavailable; no metric calculated from failed predictions"
        )
    predictions = [s["label"] for s in scored]
    results["finbert"] = report(predictions)
    sample = texts[test[:32]].tolist()
    warm = []
    per_item = []
    for _ in range(3):
        started = time.perf_counter()
        score_batch(sample)
        warm.append(time.perf_counter() - started)
        started = time.perf_counter()
        for text in sample:
            score_batch([text])
        per_item.append(time.perf_counter() - started)
    errors = [
        {
            "text_sha256": hashlib.sha256(texts[i].encode()).hexdigest(),
            "expected": labels[i],
            "predicted": p,
        }
        for i, p in zip(test, predictions)
        if p != labels[i]
    ]
    result = {
        "kind": "real model evaluation with potential training overlap; NOT independent generalization",
        "data_manifest": manifest,
        "model": MODEL_ID,
        "revision": settings.finbert_revision,
        "packages": {
            n: __import__("importlib.metadata", fromlist=["version"]).version(n)
            for n in ["torch", "transformers", "scikit-learn"]
        },
        "labels": order,
        "seed": 42,
        "split": "stratified random 80/20 diagnostic split; FinBERT training overlap unknown",
        "unique_samples": len(texts),
        "train_samples": len(train),
        "test_samples": len(test),
        "test_index_sha256": hashlib.sha256(test.tobytes()).hexdigest(),
        "results": results,
        "errors": errors,
        "benchmark": {
            "hardware": platform.platform(),
            "device": "CPU",
            "cold_load_seconds": cold,
            "test_batch_seconds": duration,
            "warm_batch_32_seconds": warm,
            "per_item_32_seconds": per_item,
            "repetitions": 3,
            "max_length": 512,
            "batch_size": 8,
            "peak_rss_native": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
            "rss_unit": "bytes" if sys.platform == "darwin" else "KiB",
        },
        "human_ticker_relevance_evaluation": "BLOCKED: genuine owner/reviewer annotations needed",
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    print(json.dumps({k: v["macro_f1"] for k, v in results.items()}))


if __name__ == "__main__":
    main()
