"""Start the installed keyless demo on loopback; terminate children on exit."""

import os
import signal
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    env = {
        **os.environ,
        "STOCKSENSE_DEMO": "true",
        "STOCKSENSE_DATA_DIR": str(ROOT / "stocksense-ai/backend/data/demo"),
    }
    # Keep demo persistence distinct from live owner data.
    commands = [
        (
            [
                str(ROOT / ".venv/bin/uvicorn"),
                "main:app",
                "--app-dir",
                str(ROOT / "stocksense-ai/backend"),
                "--host",
                "127.0.0.1",
                "--port",
                "8000",
            ],
            ROOT,
        ),
        (
            ["npm", "run", "dev", "--", "--host", "127.0.0.1"],
            ROOT / "stocksense-ai/frontend",
        ),
    ]
    children = []

    def stop(*_):
        raise KeyboardInterrupt

    signal.signal(signal.SIGTERM, stop)
    try:
        for command, cwd in commands:
            children.append(subprocess.Popen(command, cwd=cwd, env=env))
        print("Synthetic demo: http://127.0.0.1:5173 (Ctrl+C to stop)", flush=True)
        while all(p.poll() is None for p in children):
            time.sleep(0.2)
        if any(p.poll() not in {None, 0} for p in children):
            raise SystemExit(1)
    except KeyboardInterrupt:
        pass
    finally:
        for child in children:
            if child.poll() is None:
                child.terminate()
        for child in children:
            try:
                child.wait(timeout=10)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()


if __name__ == "__main__":
    main()
