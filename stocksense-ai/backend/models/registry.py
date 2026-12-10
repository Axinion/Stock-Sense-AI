"""JSON-only immutable artifact versions and atomic pointer replacement. Never load pickle."""

import hashlib
import json
import os
import re
import threading
import uuid
from datetime import datetime, timezone

from runtime import settings
from services.cache import TTLCache
from services.symbols import canonical_symbol
from xgboost import XGBClassifier

from models.features import FEATURES, VERSION

_LOCK = threading.RLock()
_LOADED = TTLCache(8, 3600)
_VERSION = re.compile(r"[a-f0-9]{32}\Z")


def root(symbol):
    return settings.data_dir / "registry" / canonical_symbol(symbol)


def checked_version(version):
    if not isinstance(version, str) or not _VERSION.fullmatch(version):
        raise ValueError("Invalid artifact version")
    return version


def load(symbol, version=None):
    with _LOCK:
        base = root(symbol)
        if base.is_symlink() or base.parent.is_symlink():
            raise ValueError("Untrusted registry path")
        if version is None:
            version = json.loads((base / "current.json").read_text())["version"]
        version = checked_version(version)
        directory = base / version
        # Reject symlinks and paths outside trusted registry, including current pointer.
        if (base / "current.json").is_symlink() or directory.is_symlink():
            raise ValueError("Untrusted registry path")
        for name in ["model.json", "metadata.json", "checksums.json"]:
            if (directory / name).is_symlink():
                raise ValueError("Untrusted artifact path")
        hashes = json.loads((directory / "checksums.json").read_text())
        for name in ["model.json", "metadata.json"]:
            if hashlib.sha256(
                (directory / name).read_bytes()
            ).hexdigest() != hashes.get(name):
                raise ValueError("Artifact checksum mismatch")
        metadata = json.loads((directory / "metadata.json").read_text())
        if (
            metadata["feature_version"] != VERSION
            or metadata["features"] != FEATURES
            or metadata["label_mapping"] != {"0": "DOWN", "1": "SIDEWAYS", "2": "UP"}
        ):
            raise ValueError("Incompatible artifact schema")
        if (
            metadata["symbol"] != canonical_symbol(symbol)
            or metadata["version"] != version
        ):
            raise ValueError("Artifact identity mismatch")
        cached = _LOADED.get(f"{settings.data_dir}:{symbol}:{version}")
        if cached is not None:
            return cached, metadata
        model = XGBClassifier(n_jobs=1)
        model.load_model(directory / "model.json")
        _LOADED.set(f"{settings.data_dir}:{symbol}:{version}", model)
        return model, metadata


def promote(symbol, version, *, allow_experimental=False):
    _, metadata = load(symbol, version)
    if metadata["status"] != "validated" and not allow_experimental:
        raise ValueError(
            "Experimental artifact needs explicit --allow-experimental promotion"
        )
    base = root(symbol)
    pointer = base / f".pointer-{uuid.uuid4().hex}"
    pointer.write_text(json.dumps({"version": version}))
    with pointer.open("rb") as f:
        os.fsync(f.fileno())
    os.replace(pointer, base / "current.json")


def save(symbol, model, report):
    with _LOCK:
        version = uuid.uuid4().hex
        base = root(symbol)
        base.mkdir(parents=True, exist_ok=True)
        stage = base / f".staging-{version}"
        stage.mkdir()
        model.save_model(stage / "model.json")
        meta = {
            "schema": 1,
            "version": version,
            "symbol": canonical_symbol(symbol),
            "feature_version": VERSION,
            "features": FEATURES,
            "label_mapping": {"0": "DOWN", "1": "SIDEWAYS", "2": "UP"},
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "status": "experimental",
            "report": report,
            "temperature": report["temperature"],
            "simulated": report["simulated"],
        }
        (stage / "metadata.json").write_text(
            json.dumps(meta, indent=2, allow_nan=False)
        )
        (stage / "checksums.json").write_text(
            json.dumps(
                {
                    name: hashlib.sha256((stage / name).read_bytes()).hexdigest()
                    for name in ["model.json", "metadata.json"]
                }
            )
        )
        for path in stage.iterdir():
            with path.open("rb") as f:
                os.fsync(f.fileno())
        os.replace(stage, base / version)
        load(symbol, version)
        return meta


def deactivate(symbol):
    with _LOCK:
        pointer = root(symbol) / "current.json"
        pointer.unlink(missing_ok=True)
