"""Explicit reproducible evaluation/training CLI. Never performs implicit downloads."""

import argparse
import json
from pathlib import Path

import bootstrap  # noqa: F401
import pandas as pd
from models.evaluation import evaluate
from models.registry import promote, save
from services.market import synthetic
from services.symbols import canonical_symbol


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--tickers", nargs="+", default=["AAPL"])
    p.add_argument("--synthetic", action="store_true")
    p.add_argument("--csv-dir", type=Path)
    p.add_argument("--source", default="owner-provided dataset")
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--save", action="store_true")
    p.add_argument("--promote", action="store_true")
    p.add_argument("--allow-experimental", action="store_true")
    args = p.parse_args()
    if args.synthetic == bool(args.csv_dir):
        p.error(
            "Choose exactly one of --synthetic or --csv-dir (Date,Open,High,Low,Close,Volume CSV)"
        )
    if args.promote and not args.save:
        p.error("--promote requires --save")
    failures = []
    for value in args.tickers:
        symbol = canonical_symbol(value)
        try:
            raw = (
                synthetic(symbol)
                if args.synthetic
                else pd.read_csv(
                    args.csv_dir / f"{symbol}.csv", index_col="Date", parse_dates=True
                )
            )
            if args.csv_dir and (args.csv_dir / "manifest.json").exists():
                manifest = json.loads((args.csv_dir / "manifest.json").read_text())
                snapshot = manifest.get("datasets", {}).get(symbol)
                if snapshot:
                    import hashlib

                    if (
                        hashlib.sha256(
                            (args.csv_dir / f"{symbol}.csv").read_bytes()
                        ).hexdigest()
                        != snapshot["sha256"]
                    ):
                        raise ValueError("Input snapshot checksum mismatch")
                raw.attrs.update(
                    retrieved_at=manifest.get("retrieved_at"), input_snapshot=snapshot
                )
            report, model = evaluate(
                raw,
                symbol,
                source="synthetic-v1" if args.synthetic else args.source,
                simulated=args.synthetic,
                output=args.output,
            )
            if args.save:
                meta = save(symbol, model, report)
                if args.promote:
                    promote(
                        symbol,
                        meta["version"],
                        allow_experimental=args.allow_experimental,
                    )
            print(
                json.dumps(
                    {
                        "symbol": symbol,
                        "selected_on_development": report["selected_on_development"],
                        "simulated": args.synthetic,
                    }
                )
            )
        except Exception as exc:
            failures.append(
                {
                    "symbol": symbol,
                    "error_type": type(exc).__name__,
                    "message": str(exc),
                }
            )
    if failures:
        print(json.dumps({"failures": failures}, indent=2))
        raise SystemExit(1)


if __name__ == "__main__":
    main()
