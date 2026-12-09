"""Verify a fresh LOCAL clone using warmed dependency caches; no claim about uncached install time."""

import json
import os
import subprocess
import tempfile
import time
from pathlib import Path

root = Path(__file__).resolve().parents[1]
output = root / "stocksense-ai/evaluation/results/clean-checkout.json"
if output.exists():
    raise SystemExit("Choose a new evidence path")
revision = subprocess.check_output(
    ["git", "rev-parse", "HEAD"], cwd=root, text=True
).strip()
rows = []
started = time.perf_counter()
with tempfile.TemporaryDirectory(prefix="stocksense-clean-checkout-") as temporary:
    clone = Path(temporary) / "repo"
    commands = [
        ["git", "clone", "--no-hardlinks", str(root), str(clone)],
        ["make", "setup", "UV_CACHE_DIR=/private/tmp/stocksense-uv-cache"],
        ["make", "lint", "test", "build"],
        ["make", "e2e"],
    ]
    env = {
        **os.environ,
        "UV_OFFLINE": "1",
        "npm_config_offline": "true",
        "npm_config_cache": "/private/tmp/stocksense-npm-cache",
        "NEWS_API_KEY": "",
        "GROQ_API_KEY": "",
        "PLAYWRIGHT_BROWSERS_PATH": "/private/tmp/stocksense-playwright",
        "STOCKSENSE_E2E_DATA_DIR": str(Path(temporary) / "demo-state"),
    }
    for i, command in enumerate(commands):
        before = time.perf_counter()
        result = subprocess.run(
            command,
            cwd=root if i == 0 else clone,
            env=env,
            capture_output=True,
            text=True,
        )
        log = Path("/private/tmp") / f"stocksense-clean-check-{i}.txt"
        log.write_text(result.stdout + result.stderr)
        rows.append(
            {
                "command": command,
                "exit_code": result.returncode,
                "seconds": time.perf_counter() - before,
                "local_log": str(log),
            }
        )
        if result.returncode:
            break
output.write_text(
    json.dumps(
        {
            "kind": "fresh local clone, warmed offline caches; not a clean-machine/download benchmark",
            "source_commit": revision,
            "python": "3.11.11",
            "node": "22.23.5",
            "keyless": True,
            "network_for_dependency_install": "disabled; warmed caches",
            "steps": rows,
            "total_seconds": time.perf_counter() - started,
            "passed": len(rows) == 4 and all(r["exit_code"] == 0 for r in rows),
        },
        indent=2,
    )
    + "\n"
)
print(output.read_text())
if not json.loads(output.read_text())["passed"]:
    raise SystemExit(1)
