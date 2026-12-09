"""Standalone research figures. Matplotlib is a development/evaluation dependency."""

import os
import tempfile
from pathlib import Path


def reliability_plot(metrics, symbol, simulated, destination):
    os.environ.setdefault(
        "MPLCONFIGDIR", str(Path(tempfile.gettempdir()) / "stocksense-matplotlib")
    )
    import matplotlib

    matplotlib.use("Agg")
    from matplotlib import pyplot as plt

    matplotlib.rcParams["svg.hashsalt"] = "stocksense-calibration-v1"
    fig, ax = plt.subplots(figsize=(6, 4), layout="constrained")
    ax.plot(
        [0, 1],
        [0, 1],
        linestyle="--",
        color="gray",
        label="Perfect reliability reference",
    )
    for name, color in [("xgboost", "#b34730"), ("xgboost_calibrated", "#276c9b")]:
        bins = [b for b in metrics[name]["reliability"] if b["count"]]
        ax.plot(
            [b["confidence"] for b in bins],
            [b["accuracy"] for b in bins],
            marker="o",
            color=color,
            label=name.replace("_", " "),
        )
    ax.set(
        xlim=(0, 1),
        ylim=(0, 1),
        xlabel="Mean maximum class probability",
        ylabel="Observed argmax accuracy",
        title=f"{symbol} held-out reliability" + (" (SYNTHETIC)" if simulated else ""),
    )
    ax.grid(alpha=0.2)
    ax.legend(fontsize=8, loc="upper left")
    destination = Path(destination)
    destination.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(destination, metadata={"Date": None})
    if destination.suffix == ".svg":
        destination.write_text(
            "\n".join(line.rstrip() for line in destination.read_text().splitlines())
            + "\n"
        )
    fig.savefig(destination.with_suffix(".png"), dpi=150)
    plt.close(fig)
