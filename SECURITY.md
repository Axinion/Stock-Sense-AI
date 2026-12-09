# Security boundary

This is local single-owner research software. Bind loopback; keep one API worker. Internet-facing owner journal use is not supported. Production settings require a read-only synthetic public demo; all journal/training reads and writes are disabled there. No code in this project executes trades or connects to a broker.

Environment is validated before dependent imports. Hosts/origins are explicit, credentialed wildcard CORS is absent, unapproved origins fail on mutations, request sizes/roles/symbols/periods/quantities are bounded, and public demo cannot train. Provider URLs are operator configuration, not request input. Research and market request budgets, chat slots and training admission are bounded. Errors carry sanitized messages/request IDs without stack traces or submitted sensitive values.

SQL values are parameterized and journal edits/deletes replay under a write transaction. CSV text is formula-neutralized. External/LLM strings render as React text, without raw HTML; links allow HTTP(S), reject credentials and unsafe schemes. Article/user text is untrusted evidence; no arbitrary execution tools or journal prompt access is available. Cloud use is explicit and never automatic.

XGBoost artifacts are JSON with version/schema/identity/checksums and atomic promotion; legacy pickle is never loaded. Only the configured trusted local registry is used; checksums do not authenticate an adversary who can alter all local files. Restrict filesystem permissions. FinBERT comes only from a pinned explicitly downloaded upstream revision and local-files-only request-time loads. Dependency upgrades and model/source trust are still necessary.

## Actual audit evidence

The original frontend install reported18 advisories (including one critical); compatible security updates resolved the scan. The first pinned Python scan reported9 in3 packages; optional older Torch/Transformers added advisories. Core and optional runtime pins were upgraded. The final `pip-audit` and `npm audit` snapshots report **zero known advisories at scan time**, not proof of vulnerability absence. See `stocksense-ai/evaluation/results/security/` for normalized output and command results.

A high-confidence heuristic scanner checked current files and full locally available Git history for selected token/private-key formats, without printing values. It found none. It does not detect every format, password or secret. This is not a professional penetration test. CI reruns it and advisory queries; hosted execution, container/base-OS scanning, a full secret-scanning engine, and independent review remain owner tasks. No key rotation or history rewrite was performed.

## Reporting

Do not publish credentials, financial records, prompts, downloaded weights, raw restricted market/news data or private reproducers in an issue. Use the repository owner's established private contact channel to report a vulnerability; no unverified security email address is invented here. If a real secret is found, revoke/rotate it at the provider before considering history changes. No history rewrite or user-data removal occurs without authorization.
