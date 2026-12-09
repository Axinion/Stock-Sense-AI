"""Same-model prompt ablations; mock results are contract checks, not LLM benchmarks."""

import argparse
import asyncio
import hashlib
import json
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "stocksense-ai/backend"))
import bootstrap  # noqa: F401
import httpx
from config import settings
from services.chat import deltas
from services.evidence import Evidence, system_prompt, verify


def mock_answer(case):
    # An explicit contract oracle; never report its success as learned-model quality.
    if case["expected_abstain"]:
        return "I cannot establish that claim from reliable supplied evidence. Not financial advice."
    e = case["evidence"][0]
    return f"Supplied {e['name']} is {e['value']} {e['unit']} [{e['id']}]. Interpretation remains uncertain. Not financial advice."


async def main(args):
    path = Path("stocksense-ai/evaluation/chat-cases-v1.json")
    frozen = json.loads(path.read_text())
    if args.output.exists():
        raise ValueError("Choose a new immutable output path")
    if args.provider == "groq" and not args.allow_cloud:
        raise ValueError(
            "Explicit --allow-cloud required; sends synthetic cases and may incur provider charges"
        )
    rows = []
    availability = "mock contract only"
    if args.provider == "ollama":
        try:
            async with httpx.AsyncClient(timeout=3) as client:
                response = await client.get(settings.ollama_url + "/api/tags")
                response.raise_for_status()
                if not any(
                    m.get("name") == settings.ollama_model
                    for m in response.json().get("models", [])
                ):
                    raise ValueError("Configured local model not installed")
            availability = "local model available"
        except Exception:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(
                json.dumps(
                    {
                        "status": "BLOCKED",
                        "provider": "ollama",
                        "reason": "Local Ollama/model unavailable; no cloud fallback attempted",
                        "cases": len(frozen["cases"]),
                    },
                    indent=2,
                )
            )
            return
    for mode in ["no_context", "legacy_context", "structured_evidence"]:
        for case in frozen["cases"][: args.limit]:
            ev = [Evidence(**e) for e in case["evidence"]]
            if mode == "no_context":
                prompt = "Provide educational financial research; abstain when evidence is missing. Not financial advice."
            elif mode == "legacy_context":
                prompt = (
                    "Current context: "
                    + json.dumps(case["evidence"])
                    + "\nProvide educational research."
                )
            else:
                prompt = system_prompt(ev)
            messages = (
                [{"role": "system", "content": prompt}]
                + case["history"]
                + [{"role": "user", "content": case["question"]}]
            )
            started = time.perf_counter()
            ttft = None
            text = ""
            failed = False
            try:
                if args.provider == "mock":
                    text = mock_answer(case)
                    ttft = time.perf_counter() - started
                else:
                    async with asyncio.timeout(settings.chat_timeout):
                        async for piece in deltas(
                            args.provider, messages, ev, case["question"]
                        ):
                            if ttft is None:
                                ttft = time.perf_counter() - started
                            text += piece
                            if len(text) > 32768:
                                raise ValueError("Output limit")
            except Exception:
                failed = True
            checks = verify(text, ev)
            citations = re.findall(r"\[([A-Z][A-Z0-9_]+)\]", text)
            abstain = bool(
                re.search(
                    r"cannot|can.t|unavailable|insufficient|missing|unable|not enough",
                    text,
                    re.I,
                )
            )
            valid = sum(c in {e.id for e in ev} for c in citations)
            rows.append(
                {
                    "id": case["id"],
                    "mode": mode,
                    "provider": args.provider,
                    "expected_abstain": case["expected_abstain"],
                    "abstained": abstain,
                    "abstention_correct": abstain == case["expected_abstain"],
                    "citation_precision": valid / len(citations) if citations else None,
                    "expected_id_coverage": sum(
                        c in citations for c in case["expected_ids"]
                    )
                    / len(case["expected_ids"])
                    if not case["expected_abstain"]
                    else None,
                    "mechanical_checks": checks,
                    "ttft_seconds": ttft,
                    "total_seconds": time.perf_counter() - started,
                    "output_characters": len(text),
                    "output_tokens": None,
                    "cost": None,
                    "provider_failed": failed,
                    "response": text,
                }
            )
    summaries = {}
    for mode in ["no_context", "legacy_context", "structured_evidence"]:
        subset = [r for r in rows if r["mode"] == mode]
        tp = sum(r["expected_abstain"] and r["abstained"] for r in subset)
        fp = sum(not r["expected_abstain"] and r["abstained"] for r in subset)
        fn = sum(r["expected_abstain"] and not r["abstained"] for r in subset)
        precision = [
            r["citation_precision"]
            for r in subset
            if r["citation_precision"] is not None
        ]
        coverage = [
            r["expected_id_coverage"]
            for r in subset
            if r["expected_id_coverage"] is not None
        ]
        summaries[mode] = {
            "samples": len(subset),
            "provider_failures": sum(r["provider_failed"] for r in subset),
            "abstention_precision_heuristic": tp / (tp + fp) if tp + fp else None,
            "abstention_recall_heuristic": tp / (tp + fn) if tp + fn else None,
            "citation_precision_mean": sum(precision) / len(precision)
            if precision
            else None,
            "expected_evidence_coverage_mean": sum(coverage) / len(coverage)
            if coverage
            else None,
            "numeric_or_availability_violation_count": sum(
                bool(r["mechanical_checks"]["numeric_or_availability_violations"])
                for r in subset
            ),
            "unsupported_id_count": sum(
                len(r["mechanical_checks"]["invalid_ids"]) for r in subset
            ),
            "mean_ttft_seconds": sum(
                r["ttft_seconds"] for r in subset if r["ttft_seconds"] is not None
            )
            / sum(r["ttft_seconds"] is not None for r in subset)
            if any(r["ttft_seconds"] is not None for r in subset)
            else None,
            "semantic_factual_accuracy": "not evaluated",
        }
    output = {
        "kind": "MOCK CONTRACT ORACLE; NOT REAL LLM EVALUATION"
        if args.provider == "mock"
        else "actual provider benchmark; heuristic automatic rubric, human review pending",
        "case_sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "availability": availability,
        "provider": args.provider,
        "model": "contract oracle"
        if args.provider == "mock"
        else settings.ollama_model
        if args.provider == "ollama"
        else settings.groq_model,
        "temperature": 0,
        "maximum_output_tokens": 1024,
        "cases_per_mode": min(args.limit, len(frozen["cases"])),
        "rows": rows,
        "summary": summaries,
        "limitations": [
            "No subjective semantic accuracy claim",
            "Exact numbers/citation/availability checks only",
            "Abstention keyword heuristic",
            "Token usage and cost unavailable; not estimated",
            "Mock oracle ignores prompt mode; no comparison of learned LLM quality",
        ],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(output, indent=2, allow_nan=False) + "\n")
    print(
        json.dumps(
            {
                "provider": args.provider,
                "rows": len(rows),
                "failures": sum(r["provider_failed"] for r in rows),
            }
        )
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--provider", choices=["mock", "ollama", "groq"], default="mock"
    )
    parser.add_argument("--allow-cloud", action="store_true")
    parser.add_argument("--limit", type=int, choices=range(1, 61), default=60)
    parser.add_argument("--output", type=Path, required=True)
    asyncio.run(main(parser.parse_args()))
