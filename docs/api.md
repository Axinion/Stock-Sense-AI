# API contracts

Run locally and inspect `/docs` or `/openapi.json` for typed request schemas. Existing prefixes are retained. Error JSON has `code`, `message`, compatibility `error`, and `request_id`; validation never echoes submitted values. Common statuses: 400 invalid data/period, 403 trust-boundary denial, 404 missing trade/model, 409 oversell/incompatible artifact/confirmation required, 413 body limit, 422 schema validation, 429 capacity/rate limit, 503 provider/local-readiness failure. Client requests have generated `X-Request-ID`.

| Area | Routes | Semantics |
|---|---|---|
| Health | GET `/health`, `/health/live`, `/health/ready` | Compatibility summary; local liveness/readiness only, no live-provider probe |
| Configuration | GET `/api/config`, `/api/metrics` | Safe flags and local aggregate counts; no secrets |
| Market | GET `/api/stocks/quote/{ticker}`, `/history/{ticker}`, `/indicators/{ticker}`, `/info/{ticker}` | Validated symbols; daily completed close/source/as-of/simulated/stale fields; history list for frontend compatibility |
| Sentiment | GET `/api/sentiment/news/{ticker}`, `/aggregate/{ticker}` | Count1–20; unavailable separate from neutral; coverage, provenance, full probabilities when scored |
| Prediction | GET `/api/predict/{ticker}`, `/models` | No implicit training; origin, next target session, threshold, probabilities, version, calibration and holdout baseline context |
| Training | POST `/api/predict/train/{ticker}` | Disabled by default/public; 202 job, fixed owner CSV or explicit demo synthetic; no moving-window training promise |
| Training status | GET `/api/predict/train/status/{ticker}` | Latest local job: queued/running/succeeded/failed/cancelled, timestamps and sanitized failure |
| Training cancellation | POST `/api/predict/train/jobs/{id}/cancel` | Disabled unless local training enabled; 202 cooperative cancellation request |
| Chat | GET `/api/chat/status`, `/context/{ticker}`; POST `/message`, `/stream` | Explicit `ai_provider`: auto/ollama local only, groq explicit cloud; bounded read-only evidence |
| Journal | POST/GET `/api/journal/trades`; GET/PUT/DELETE `/trades/{id}` | Long-only USD FIFO; date/finite positive values; fees; transactional replay on mutations |
| Portfolio | GET `/api/journal/portfolio`, `/portfolio/history`, `/stats` | Unknown valuations remain null; history is trade-date position value, not TWR |
| Export | GET `/api/journal/export` | Entire CSV, quoted and text formula-neutralized |
| Watchlist | GET `/api/journal/watchlist`, `/watchlist/prices`; POST/DELETE `/watchlist/{ticker}` | SQLite uniqueness, maximum100 symbols |
| Bulk delete | DELETE `/api/journal/trades/all`, `/watchlist/all` | Explicit `X-Confirm-Delete: all trades` / `all watchlist`; trade DB backup before deletion; never available in public mode |

Journal fields: `ticker`, `action` BUY/SELL, date YYYY-MM-DD (no future), quantity, price_per_share, fees≥0, notes≤2000. Money and quantities accept decimal strings up to eight decimal places, bounded magnitude. Example:

```json
{"ticker":"AAPL","action":"BUY","date":"2026-01-02","quantity":"2.5","price_per_share":"100.00","fees":"1.00","notes":"practice"}
```

P&L uses Decimal until response rounding. Legacy REAL-column storage remains subject to its historical binary precision; migration preserves values. `cash_flow` explicitly signs buys negative/sells positive, net of fees. Legacy `total_cost` retains notional-plus-fees compatibility and is not a sell-proceeds metric.

## Streaming contract

SSE frames have `event: metadata|delta|completion|error` plus JSON `data` with matching `type`. Metadata includes provider/model/evidence/partial/simulated and provisional status. Delta includes `token`. Exactly one terminal completion or error occurs; disconnect/cancel can end transmission without a received terminal event. Completion includes response/evidence/mechanical verification. An error means partial text remains unverified. UTF-8/CRLF/chunk boundaries are buffered; malformed or truncated streams are not treated as successful.

History accepts only user/assistant, at most10 entries/4,000 characters each; actual prompt history is further bounded to8,000 characters. Message≤4,000, request≤64KiB, generated≤1,024 provider tokens/32KiB text, two default concurrent chats and a total60s timeout. Research requests have a global local60/minute budget; market/news120/minute. These are single-process protective budgets, not multi-tenant quotas. No journal holdings, arbitrary execution tools, cloud fallback or transactional financial integration exists.

Public mode requires synthetic demo and rejects all journal/training reads and writes. Authenticated public owner mode is intentionally unimplemented; production settings fail closed unless the public read-only demo boundary is selected.
