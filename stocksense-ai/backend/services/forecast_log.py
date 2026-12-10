"""Private, first-write-only prospective forecasts; explicit scoring after target close."""

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from runtime import settings

from services.market import CALENDAR


def now():
    return datetime.now(timezone.utc)


@contextmanager
def connect():
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(settings.data_dir / "forecasts.db", timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("""CREATE TABLE IF NOT EXISTS forecasts (
      id INTEGER PRIMARY KEY, symbol TEXT NOT NULL, version TEXT NOT NULL,
      origin TEXT NOT NULL, target TEXT NOT NULL, recorded_at TEXT NOT NULL,
      payload TEXT NOT NULL, outcome TEXT,
      UNIQUE(symbol, version, origin, target))""")
    try:
        with db:
            yield db
    finally:
        db.close()


def record(payload):
    if settings.demo or settings.public or payload.get("stale"):
        return {
            "status": "not_recorded",
            "reason": "Only fresh private market forecasts are tracked.",
        }
    recorded_at = now()
    if pd.Timestamp(recorded_at) >= CALENDAR.session_open(payload["target_session"]):
        return {
            "status": "not_recorded",
            "reason": "Target session has already opened; retrospective predictions are not tracked.",
        }
    with connect() as db:
        db.execute(
            "INSERT OR IGNORE INTO forecasts(symbol,version,origin,target,recorded_at,payload) VALUES(?,?,?,?,?,?)",
            (
                payload["ticker"],
                payload["model_version"],
                payload["forecast_origin"],
                payload["target_session"],
                recorded_at.isoformat(),
                json.dumps(payload, allow_nan=False),
            ),
        )
        row = db.execute(
            "SELECT id,recorded_at FROM forecasts WHERE symbol=? AND version=? AND origin=? AND target=?",
            (
                payload["ticker"],
                payload["model_version"],
                payload["forecast_origin"],
                payload["target_session"],
            ),
        ).fetchone()
    return {
        "status": "recorded",
        "id": row["id"],
        "recorded_at": row["recorded_at"],
        "note": "First snapshot per model/origin/target is immutable; later revisions do not replace it.",
    }


def list_forecasts(symbol, limit=100):
    with connect() as db:
        rows = db.execute(
            "SELECT * FROM forecasts WHERE symbol=? ORDER BY id DESC LIMIT ?",
            (symbol, limit),
        ).fetchall()
    result = []
    for row in rows:
        p = json.loads(row["payload"])
        result.append(
            {
                "id": row["id"],
                "version": row["version"],
                "recorded_at": row["recorded_at"],
                "origin": row["origin"],
                "target": row["target"],
                "prediction": p["prediction"],
                "decision": p.get("decision", "issued"),
                "reasons": p.get("abstention_reasons", []),
                "probabilities": p["probabilities"],
                "outcome": json.loads(row["outcome"]) if row["outcome"] else None,
            }
        )
    issued = [r for r in result if r["outcome"] and r["decision"] == "issued"]
    settled = [r for r in result if r["outcome"]]
    return {
        "forecasts": result,
        "summary": {
            "scope": f"Latest {limit} recorded forecasts, across model versions; not independent trading trials.",
            "total": len(result),
            "settled": len(settled),
            "pending": len(result) - len(settled),
            "issued_scored": len(issued),
            "accuracy": sum(
                r["prediction"] == r["outcome"]["direction"] for r in issued
            )
            / len(issued)
            if issued
            else None,
            "coverage": len(issued) / len(settled) if settled else None,
            "brier_score": float(
                np.mean(
                    [
                        sum(
                            (
                                r["probabilities"][label]
                                - (label.upper() == r["outcome"]["direction"])
                            )
                            ** 2
                            for label in ["down", "sideways", "up"]
                        )
                        for r in issued
                    ]
                )
            )
            if issued
            else None,
        },
    }


def score(symbol, raw):
    # Snapshot prices can be retrospectively adjusted. Record the actual basis used.
    closed = CALENDAR.sessions_in_range(raw.index.min(), raw.index.max())
    closed = {
        str(t.date()) for t in closed if CALENDAR.session_close(t) < pd.Timestamp(now())
    }
    prices = {
        str(pd.Timestamp(ix).date()): float(row.Close) for ix, row in raw.iterrows()
    }
    updated = 0
    with connect() as db:
        rows = db.execute(
            "SELECT * FROM forecasts WHERE symbol=? AND outcome IS NULL", (symbol,)
        ).fetchall()
        for row in rows:
            if (
                row["target"] not in closed
                or row["origin"] not in prices
                or row["target"] not in prices
            ):
                continue
            if pd.Timestamp(row["recorded_at"]) >= CALENDAR.session_open(row["target"]):
                continue
            start, end = prices[row["origin"]], prices[row["target"]]
            if not np.isfinite([start, end]).all() or min(start, end) <= 0:
                continue
            p = json.loads(row["payload"])
            threshold = p["threshold"]
            change = end / start - 1
            direction = (
                "UP"
                if change > threshold + 1e-12
                else "DOWN"
                if change < -threshold - 1e-12
                else "SIDEWAYS"
            )
            outcome = {
                "direction": direction,
                "return_pct": change * 100,
                "origin_close": start,
                "target_close": end,
                "scored_at": now().isoformat(),
                "source": raw.attrs.get("source", "provider snapshot"),
                "basis": "Adjusted close-to-close vendor snapshot; later revisions are not rewritten.",
            }
            updated += db.execute(
                "UPDATE forecasts SET outcome=? WHERE id=? AND outcome IS NULL",
                (json.dumps(outcome, allow_nan=False), row["id"]),
            ).rowcount
    return {"scored": updated, **list_forecasts(symbol)}
