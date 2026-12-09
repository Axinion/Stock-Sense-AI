"""Render existing frozen metrics; no training or holdout selection occurs."""

import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "stocksense-ai/backend"))
from models.plotting import reliability_plot

root = Path(__file__).resolve().parents[1]
output = root / "stocksense-ai/evaluation/results/calibration-plots-final"
if output.exists():
    raise SystemExit("Refusing to overwrite immutable plot directory")
output.mkdir()
manifest = {}
for path in sorted(
    (root / "stocksense-ai/evaluation/results/real-snapshot-replay-v2").glob(
        "*-evaluation.json"
    )
):
    report = json.loads(path.read_text())
    reliability_plot(
        report["holdout"]["metrics"],
        report["symbol"],
        report["simulated"],
        output / f"{report['symbol']}.svg",
    )
    manifest[report["symbol"]] = {
        "source_json_sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "source_json": str(path.relative_to(root)),
    }
(output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
