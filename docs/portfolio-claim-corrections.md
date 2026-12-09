# Proposed StockSense-only portfolio and résumé corrections

Status: **REFERENCE ONLY - EXTERNAL EDITS REVERTED AT OWNER REQUEST**. An isolated portfolio worktree was used for the initially approved corrections. The owner then withdrew that approval. All four edited external files were restored to their original Git versions; all three PDF SHA-256 hashes were verified against their originals, and the generated external manifest was removed. No external edits were committed, pushed or published. The original portfolio checkout was never changed. Further work is restricted to the StockSense repository.

Read-only inspection found the profile README's StockSense description consistent with the original React/FastAPI/FinBERT/XGBoost/Groq/Ollama architecture. No change is proposed there. The separate portfolio project card and three résumé copies contain StockSense-specific claims that are not supported by the repository.

## Exact targets

- `Portfolio-Mihir-/index.html`, StockSense project card only (around line159).
- `Portfolio-Mihir-/assets/Mihir_Pandya_Resume.pdf`, StockSense section on page1; this is the résumé linked from the portfolio.
- `Portfolio-Mihir-/assets/mihir-pandya-resume.pdf`, StockSense section on page1; preserve both pages and unrelated content.
- `Portfolio-Mihir-/assets/mihir_pandya_AI.pdf`, same StockSense section on page1; preserve both pages and unrelated content.

Existing portfolio base: `21c9b85796ce49fc6d476658666bb6a3444f075f`, branch `codex/align-latest-resume-content`. The isolated branch did not alter that original branch. No publication, push, or deployment is authorized by this proposal.

## Unsupported StockSense wording to replace

- “Agentic Market Intelligence” and multi-agent analytical question answering.
- “Four LangGraph sub-agents with tool calling and RAG for multi-hop research.”
- LangGraph orchestration, autonomous multi-hop/multi-step retrieval/reasoning and a Streamlit frontend in the résumé project sections.
- Reducing time-to-insight from hours to under30 seconds; no user-task comparison measured this.

Do not remove LangGraph/FAISS/Streamlit from unrelated skill lists or other experience: those claims were not audited in this task. No external career/employer metric has been verified.

## Proposed portfolio card

**Title:** StockSense AI

**Subtitle:** Financial Research Dashboard

**Description:** A local research dashboard combining timestamped evidence, financial sentiment, experimental price models, and a practice journal.

- Timestamped evidence context, cited sources, and cancellable Groq/Ollama SSE chat.
- FinBERT tone analysis and purged XGBoost experiments with explicit baselines; no demonstrated trading edge.
- Long-only USD FIFO journal, versioned JSON models, and a keyless synthetic demo.

**Stack:** React · FastAPI · FinBERT · XGBoost · SQLite · Groq/Ollama

## Proposed résumé project section

**StockSense AI - Financial Research Dashboard | React, FastAPI, FinBERT, XGBoost, Groq/Ollama**

- React/FastAPI workflows with timestamped evidence, financial sentiment, SSE chat and a long-only USD FIFO journal.
- Purged walk-forward evaluation, baselines, calibration and ablations on seven historical snapshots; no demonstrated trading edge.
- Keyless synthetic demo, versioned JSON models and automated tests; real-LLM and human news-relevance reviews remain pending.

This wording describes project behavior without inventing personal contribution attribution, a comparative time saving, profitability, independent NLP generalization, real-model query counts or production usage. Owner confirmation of contribution attribution remains appropriate before using first-person accomplishment wording.

## Reference wording only

The wording above remains a repository-local evidence reference. Do not apply it to external career files under the current task authorization.
