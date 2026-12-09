"""Opt-in, no-key Yahoo snapshot for personal research. Never commit vendor CSV files."""

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "stocksense-ai/backend"))
from services.market import normalize


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--acknowledge-personal-research", action="store_true")
    args = p.parse_args()
    if not args.acknowledge_personal_research:
        p.error(
            "Read docs/data-card.md; explicit personal-research acknowledgment required"
        )
    import yfinance as yf

    args.output.mkdir(parents=True, exist_ok=True)
    manifest = {
        "start": "2015-01-02",
        "end_exclusive": "2026-12-08",
        "source": "Yahoo Finance via yfinance",
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "adjustment": "auto_adjust=True split/dividend snapshot; not point-in-time",
        "timezone": "America/New_York session dates",
        "currency": "USD",
        "redistribution": "not authorized; local research only",
        "datasets": {},
        "failures": [],
    }
    for sym in ["AAPL", "TSLA", "NVDA", "MSFT", "GOOGL", "AMZN", "SPY"]:
        try:
            destination = args.output / f"{sym}.csv"
            if destination.exists():
                raise FileExistsError(
                    "Immutable snapshot exists; choose a new output directory"
                )
            raw = yf.Ticker(sym).history(
                start=manifest["start"],
                end=manifest["end_exclusive"],
                interval="1d",
                auto_adjust=True,
                timeout=10,
                raise_errors=True,
            )
            d = normalize(raw, sym)
            if len(d) < 300:
                raise ValueError("Insufficient rows")
            d.to_csv(destination, index_label="Date")
            manifest["datasets"][sym] = {
                "rows": len(d),
                "sha256": hashlib.sha256(destination.read_bytes()).hexdigest(),
                "start": str(d.index[0]),
                "end": str(d.index[-1]),
            }
            print(json.dumps({"symbol": sym, "rows": len(d)}), flush=True)
        except Exception as exc:
            # Provider exceptions can carry internal URLs; retain only error category.
            manifest["failures"].append(
                {"symbol": sym, "error_type": type(exc).__name__}
            )
            print(json.dumps({"symbol": sym, "failed": type(exc).__name__}), flush=True)
    (args.output / "manifest.json").write_text(json.dumps(manifest, indent=2))
    if manifest["failures"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
