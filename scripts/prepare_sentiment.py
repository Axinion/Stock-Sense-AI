"""Explicit download step, never called from API requests or demo. Noncommercial research only."""

import argparse
import hashlib
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "stocksense-ai/backend"))
from config import settings


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--acknowledge-noncommercial-research", action="store_true")
    args = parser.parse_args()
    if not args.acknowledge_noncommercial_research:
        parser.error(
            "Read docs/data-card.md and acknowledge restricted noncommercial research use"
        )
    from huggingface_hub import snapshot_download

    path = snapshot_download(
        "ProsusAI/finbert",
        revision=settings.finbert_revision,
        cache_dir=settings.data_dir / "finbert",
        allow_patterns=[
            "config.json",
            "pytorch_model.bin",
            "vocab.txt",
            "tokenizer_config.json",
            "special_tokens_map.json",
        ],
    )
    directory = settings.data_dir / "sentiment-dataset"
    directory.mkdir(parents=True, exist_ok=True)
    data = json.load(
        urllib.request.urlopen(
            "https://huggingface.co/api/datasets/takala/financial_phrasebank"
        )
    )
    revision = data["sha"]
    url = f"https://huggingface.co/datasets/takala/financial_phrasebank/resolve/{revision}/data/FinancialPhraseBank-v1.0.zip"
    content = urllib.request.urlopen(url).read()
    (directory / "FinancialPhraseBank-v1.0.zip").write_bytes(content)
    manifest = {
        "model": "ProsusAI/finbert",
        "model_revision": settings.finbert_revision,
        "model_files": {
            p.name: hashlib.sha256(p.read_bytes()).hexdigest()
            for p in Path(path).iterdir()
            if p.is_file()
        },
        "dataset": "takala/financial_phrasebank",
        "dataset_revision": revision,
        "dataset_sha256": hashlib.sha256(content).hexdigest(),
        "dataset_license": "CC-BY-NC-SA-3.0",
        "model_license_review": "current model card declares CC-BY-NC-SA-4.0; pinned historical card lacks license metadata; no redistribution grant inferred",
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "training_overlap": "PhraseBank used to fine-tune FinBERT; unknown exact membership, not independent generalization",
    }
    (directory / "manifest.json").write_text(json.dumps(manifest, indent=2))
    print(
        json.dumps(
            {
                "downloaded": True,
                "model_revision": settings.finbert_revision,
                "dataset_revision": revision,
            }
        )
    )


if __name__ == "__main__":
    main()
