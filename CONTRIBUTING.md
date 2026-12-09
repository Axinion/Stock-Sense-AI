# Contributing

Use the root README and pinned Python/Node/uv lockfiles. Work on a dedicated branch; `make setup`, `make lint test build`, `make e2e` and `make security` are the local gates. Browser installation needs network once. Tests/benchmarks must use synthetic fixtures, isolated temporary state and no paid providers or owner database.

Financial changes must preserve causal feature/label alignment, session-aware purges, train-only preprocessing, and a frozen holdout protocol. Record code/data/config hashes and negative baseline findings. New holdout analysis must be explicitly labeled exploratory/replay, not silently retuned. Never commit raw vendor datasets, model weights, API keys, SQLite files or private screenshots.

Keep routes thin and existing UI/navigation coherent. Demonstrate correctness with edge cases; do not add agent/vector/distributed frameworks to match résumé wording. Document source/model terms, missing human annotations, provider failure states and measured—not invented—benchmarks. No profit, production-usage, real-time-feed or semantic-verification claim without evidence.

Code license is pending owner selection. Do not assume permission to relicense upstream model/data assets. Changes do not authorize public deployment, paid API calls, financial transactions, merge or Git history rewrite.
