"""Single-process local admission control. CPU training runs in a timeout-bound child."""

import json
import os
import subprocess
import sys
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from runtime import settings

from services.symbols import canonical_symbol


def timestamp():
    return datetime.now(timezone.utc).isoformat()


class TrainingCancelled(RuntimeError):
    pass


class QueueFull(RuntimeError):
    pass


class TrainingJobs:
    def __init__(self, workers=1, capacity=2):
        self.capacity = capacity
        self.pool = ThreadPoolExecutor(
            max_workers=workers, thread_name_prefix="training-control"
        )
        self.lock = threading.RLock()
        self.jobs = {}
        self.active = {}
        self.directory = settings.data_dir / "jobs"
        self.directory.mkdir(parents=True, exist_ok=True)
        for path in sorted(
            self.directory.glob("*.json"), key=lambda p: p.stat().st_mtime
        )[-128:]:
            job = json.loads(path.read_text())
            if job["status"] in {"running", "queued"}:
                job.update(
                    status="failed",
                    error="Interrupted by service restart",
                    finished_at=timestamp(),
                )
                path.write_text(json.dumps(job))
            self.jobs[job["id"]] = job

    def persist(self, job):
        path = self.directory / f"{job['id']}.json"
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(job))
        temporary.replace(path)

    def submit(self, symbol, fn, *, snapshot_id=None):
        symbol = canonical_symbol(symbol)
        with self.lock:
            if symbol in self.active:
                return dict(self.jobs[self.active[symbol]])
            if len(self.active) >= self.capacity:
                raise QueueFull("Training queue full")
            job = {
                "id": uuid.uuid4().hex,
                "ticker": symbol,
                "status": "queued",
                "snapshot_id": snapshot_id,
                "created_at": timestamp(),
            }
            if len(self.jobs) >= 128:
                oldest = next(
                    (
                        k
                        for k, v in self.jobs.items()
                        if v["status"] not in {"queued", "running"}
                    ),
                    None,
                )
                if oldest is not None:
                    self.jobs.pop(oldest)
            self.jobs[job["id"]] = job
            self.active[symbol] = job["id"]
            self.persist(job)
            self.pool.submit(self.run, job, fn)
            return dict(job)

    def cancel(self, job_id):
        with self.lock:
            job = self.jobs.get(job_id)
            if job is None:
                raise KeyError(job_id)
            if job["status"] in {"queued", "running"}:
                job["cancel_requested"] = True
                self.persist(job)
            return dict(job)

    def run(self, job, fn):
        with self.lock:
            job.update(status="running", started_at=timestamp())
            self.persist(job)
        try:
            if job.get("cancel_requested"):
                raise TrainingCancelled()
            fn(job)
            job["status"] = "cancelled" if job.get("cancel_requested") else "succeeded"
        except TrainingCancelled:
            job["status"] = "cancelled"
        except Exception:
            job.update(
                status="failed",
                error="Training failed; inspect local CLI output/configuration",
            )
        finally:
            with self.lock:
                job["finished_at"] = timestamp()
                self.persist(job)
                self.active.pop(job["ticker"], None)

    def close(self):
        # Child command has a hard timeout; pending jobs finish before shutdown.
        self.pool.shutdown(wait=True, cancel_futures=False)


def train_child(job):
    from pathlib import Path

    output = settings.data_dir / "experiments" / job["id"]
    cmd = [
        sys.executable,
        str(Path(__file__).resolve().parents[1] / "train_models.py"),
        "--tickers",
        job["ticker"],
        "--output",
        str(output),
        "--save",
    ]
    if settings.demo:
        cmd.append("--synthetic")
    else:
        directory = settings.data_dir / "datasets"
        if job.get("snapshot_id"):
            directory = directory / job["ticker"] / job["snapshot_id"]
            cmd.extend(
                [
                    "--source",
                    "Yahoo Finance via yfinance, private immutable adjusted-price snapshot",
                ]
            )
        if not (directory / f"{job['ticker']}.csv").exists():
            raise ValueError("Import a fixed authorized CSV snapshot first")
        cmd.extend(["--csv-dir", str(directory)])
    output.mkdir(parents=True)
    with (output / "training.log").open("w") as log:
        child_env = {
            **os.environ,
            "STOCKSENSE_DATA_DIR": str(settings.data_dir.resolve()),
            "STOCKSENSE_DEMO": "true" if settings.demo else "false",
        }
        process = subprocess.Popen(
            cmd, stdout=log, stderr=subprocess.STDOUT, env=child_env
        )
        start = time.monotonic()
        try:
            while process.poll() is None:
                if job.get("cancel_requested"):
                    raise TrainingCancelled()
                if time.monotonic() - start > 300:
                    raise subprocess.TimeoutExpired(cmd, 300)
                time.sleep(0.1)
            if process.returncode:
                raise subprocess.CalledProcessError(process.returncode, cmd)
        finally:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
