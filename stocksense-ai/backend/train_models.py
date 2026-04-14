#!/usr/bin/env python3
"""
Pre-train XGBoost direction models for common tickers.

Run from the stocksense-ai project root:
  python backend/train_models.py
"""

from __future__ import annotations

import time
from typing import Any

from models.price_predictor import train_model

TICKERS = ["AAPL", "TSLA", "NVDA", "MSFT", "GOOGL", "AMZN", "SPY"]
SLEEP_SEC = 2.0


def main() -> None:
    results: list[dict[str, Any]] = []
    for i, ticker in enumerate(TICKERS):
        if i > 0:
            time.sleep(SLEEP_SEC)
        print(f"\n📊 Training {ticker}...")
        try:
            result = train_model(ticker, period="5y")
            acc = float(result.get("accuracy", 0.0))
            print(f"✅ {ticker}: {acc:.1%} accuracy")
            results.append(
                {"ticker": ticker, "ok": True, "accuracy": acc, "error": None}
            )
        except Exception as e:
            print(f"❌ {ticker} failed: {e}")
            results.append(
                {"ticker": ticker, "ok": False, "accuracy": None, "error": str(e)}
            )

    print("\n" + "=" * 56)
    print("SUMMARY")
    print("=" * 56)
    w_t = max(6, max(len(r["ticker"]) for r in results))
    header = f"{'Ticker':<{w_t}}  {'Status':<10}  {'Accuracy':<12}  Error"
    print(header)
    print("-" * len(header))
    for r in results:
        st = "OK" if r["ok"] else "FAILED"
        acc_s = f"{r['accuracy']:.1%}" if r["ok"] and r["accuracy"] is not None else "—"
        err = (r["error"] or "")[:40] + ("…" if r["error"] and len(r["error"]) > 40 else "")
        print(f"{r['ticker']:<{w_t}}  {st:<10}  {acc_s:<12}  {err}")
    ok_n = sum(1 for r in results if r["ok"])
    print("-" * len(header))
    print(f"Completed {ok_n}/{len(results)} successfully.")


if __name__ == "__main__":
    main()
