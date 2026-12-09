# Local deployment and optional providers

The verified path is native macOS arm64 with pinned Python3.11.11/Node22.23.5. Linux/containers are configured but not locally executed. No Docker engine is installed on the validation host. Do not claim Docker verification or production readiness from these files alone.

## Native demo / owner

`make demo` installs locked dependencies then starts two loopback processes. Subsequent offline start: `.venv/bin/python scripts/demo.py`. Persistent synthetic-practice state is `backend/data/demo/`; owner live data defaults to `backend/data/` or an absolute `STOCKSENSE_DATA_DIR`. `.env` loads from the backend directory before settings. Processes run one API worker; process-local quotas, cache and training admission are not safe across multiple workers.

Live: leave `STOCKSENSE_DEMO=false` and bind uvicorn to127.0.0.1. Optional keys remain backend-only and are never copied into frontend configuration. Unknown data/model state is shown as unavailable. Host/origin lists are explicit JSON arrays. Provider settings are operator-only; no endpoint accepts an arbitrary provider URL.

## Container configuration (verification pending)

From the repository root:

```sh
docker compose up --build --wait
python3 scripts/smoke_http.py --url http://127.0.0.1:8080
# Stop without deleting the persistent named volume:
docker compose down
```

The only published port binds127.0.0.1:8080. Frontend nginx proxies `/api` and `/health` to the internal backend; no browser CORS exception is needed. Both images use nonroot users and pinned version tags, backend persists `/data`, and Compose caps CPU/memory/capabilities. Tags are not digest-pinned and base-OS/container vulnerability scanning remains an owner verification task. First-volume ownership, Linux dependency compatibility and proxy/SSE behavior must be verified with the actual engine before release. Do not run `down -v` against valued data.

For a hosted read-only demo, set `STOCKSENSE_DEMO=true`, `STOCKSENSE_PUBLIC=true`, `STOCKSENSE_ENVIRONMENT=production`, `STOCKSENSE_TRAINING_ENABLED=false`, and explicit public host/origins. Journal and training routes then return403, including private reads. Add TLS at a managed reverse proxy. This change has not published any site. Public owner journal use is unsupported without standard authentication and authorization; do not expose local-owner mode. The Docker example remains loopback only.

## Ollama / Groq

Ollama is optional; install a model separately on the owner machine and configure its exact tag in `STOCKSENSE_OLLAMA_MODEL`. Auto and Ollama never fall back to cloud. On native host use `http://127.0.0.1:11434`; Docker containers cannot reach host Ollama through their own localhost. An operator may configure Docker Desktop's `http://host.docker.internal:11434`, or an explicitly reviewed Linux host gateway; do not expose that model service publicly.

Selecting Groq explicitly sends user message/history and typed public research evidence to its fixed HTTPS API. No holdings/journal are included. API charges/limits depend on the account. No completion probe or cloud benchmark is performed automatically. The current local Ollama check returned unavailable; no paid API was called.

## CI and reproducibility

`ci.yml` uses full commit pins for trusted Actions, least-privilege read permissions, bounded jobs, no deploy/merge step, no required repository secrets and report retention7 days. Native gates: frozen uv/npm install, dependency consistency, lint/types, per-module coverage, component/browser tests, build, heuristic historical-secret scan and advisory queries. Containers have a separate smoke job. No hosted run was triggered, and no badge is claimed.

`research.yml` is manually triggered and requires explicit noncommercial-terms acknowledgement. It uses no paid APIs, has a30-minute ceiling and uploads metrics rather than raw data/weights. Do not treat it as evidence until actually run.
