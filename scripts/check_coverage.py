"""Gate each critical core module; tests and command wrappers are excluded from this gate."""

import json

report = json.load(open("coverage.json"))
critical = [
    "config.py",
    "models/features.py",
    "models/evaluation.py",
    "models/registry.py",
    "models/price_predictor.py",
    "persistence/database.py",
    "persistence/ledger.py",
    "services/cache.py",
    "services/market.py",
    "services/chat.py",
    "services/evidence.py",
    "services/news.py",
    "services/jobs.py",
]
failures = []
for suffix in critical:
    key = "stocksense-ai/backend/" + suffix
    percent = report["files"][key]["summary"]["percent_covered"]
    if percent < 80:
        failures.append((suffix, percent))
print(
    json.dumps(
        {
            "minimum_line_percent": 80,
            "critical_modules": len(critical),
            "failures": failures,
        }
    )
)
if failures:
    raise SystemExit(1)
