# Operations and recovery

## Status and troubleshooting

- `/health/live`: app process only. `/health/ready`: local SQLite quick-check/schema. `/health`: compatibility summary; optional providers are not probed.
- `/api/config`: current demo/public/training flags. A demo banner must appear for synthetic data. Live mode must never silently substitute synthetic fixtures.
- `/api/metrics`: local request status counts, market cache hits/misses and admitted training count. Structured logs expose request ID, method/status and elapsed time, excluding prompts, records and credentials. No hosted telemetry sink is configured. Metrics also expose bounded active-model count/oldest age, cached provider status, successful market fetch duration totals, sentiment scored/failed counts, prediction cache counts and job states. No network probe is performed by the metrics endpoint. Long-term provider-specific time-series dashboards are not provided.
- Quote/history503: inspect provider availability/rate limit and supported US symbol/calendar. No stale-if-error fallback is used. Cached data expires after60s by default; underlying bar `as_of` and `stale` remain separate from retrieval time.
- Prediction404: no promoted compatible model. Prediction409: feature/registry incompatibility. Run explicit CLI/review evaluation; never revive a legacy pickle.
- Sentiment unavailable: absent key, unknown relevance, missing local FinBERT cache or inference error. It is not neutral. Run explicit preparation only after rights review.
- Chat unavailable: check selected provider/model. Auto is local only, with no cloud fallback. Cancellation discards authoritative status of partial text; do not paste it back as a verified answer.
- SQLite409: oversell/dependent edit/delete or invalid legacy ledger. Export before correcting data. Do not delete old records to make a test pass.

## Backup / restore

Stop the backend for a consistent owner-controlled backup, or use SQLite's backup API (which handles WAL):

```sh
.venv/bin/python - <<'PY'
import sqlite3
from pathlib import Path
source = Path('stocksense-ai/backend/data/demo/journal.db') # choose the intended owner/demo path
backup = Path('/absolute/new/location/journal.backup.db')   # a NEW destination
if backup.exists():
    raise SystemExit('Choose a new backup filename')
with sqlite3.connect(source) as src, sqlite3.connect(backup) as dst:
    src.backup(dst)
PY
```

For restore, stop all processes, preserve current database/WAL files in a new archival location, check the backup with SQLite `PRAGMA integrity_check`, and copy it to the intended journal path only after owner review. Start one process and verify schema/readiness, trade counts and watchlist. Automated tests cover legacy migration/backup, SQLite backup/restore roundtrip, backend app restart persistence and rollback on rejected mutations. Full container/host disaster recovery is unverified.

Migration to schema1 creates a backup of a legacy DB, adds fees and a SQLite watchlist, imports canonical JSON tickers transactionally, and preserves the JSON source. Invalid JSON fails visibly rather than destroying the original. Newer unknown schema versions fail closed. Bulk trade deletion requires a confirmation header and creates a separate SQLite backup first; public mode cannot invoke it. Disk backups/artifact histories are not automatically deleted.

## Jobs, rollback and resource bounds

Training disabled by default; enable only for local owner use. Capacity defaults to2 admitted jobs and one child at a time, deduplicated by ticker/configuration. A child has300s execution time plus up to5s termination grace. Cancel by job ID; cancellation is cooperative, and queued cancellations are acknowledged when a worker reaches them. Restart marks interrupted jobs failed. Disk logs/statuses remain local; memory keeps128 status entries. Use one API process.

Model versions are immutable. Inspect the previous complete version, then call `models.registry.promote` with explicit experimental approval to roll back the pointer. Integrity mismatch does not authorize editing checksums. A failed/staged new version never replaces the current pointer.

Caches are bounded (default128 entries, eight loaded models), request bodies64KiB, histories/output bounded, expensive request budgets global per process, chats two concurrent. Provider HTTP timeouts and one bounded transient retry are configured; internal vendor operations can involve multiple HTTP requests. No end-to-end live-provider SLA is promised.

## Benchmarks

`scripts/benchmark.py` creates a temporary synthetic journal and forbids network. It measures20 endpoint requests after3 warmups at concurrency4, isolated create/delete pairs, cached/uncached demo prediction, safe artifact loading, training/evaluation, mock chat total and direct-generator first token. In-process TestClient excludes proxy/socket latency; cold lifecycle does not measure a fresh installation. The reference ten-minute setup and60-second clean-process demo targets remain unmeasured on a clean machine. Real FinBERT CPU batching/cold/warm measurements are separate.

No original-backend before/after latency baseline was captured: initial runtime had unpinned heavyweight imports and no tests. Existing frontend baseline built successfully but lint failed4 checks; dependency baseline reported18 npm advisories. Report only measured current values, never an improvement percentage against an absent baseline.
