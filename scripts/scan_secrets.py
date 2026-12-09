"""High-confidence heuristic secret scan of current files AND complete local Git history.
Never prints secret values. Not a guarantee that secrets do not exist.
"""

import json
import re
import subprocess
from pathlib import Path

PATTERNS = {
    "private_key": re.compile(rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    "github_token": re.compile(
        rb"(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})"
    ),
    "groq_key": re.compile(rb"gsk_[A-Za-z0-9]{40,}"),
    "openai_key": re.compile(rb"sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}"),
    "aws_access_key": re.compile(rb"AKIA[0-9A-Z]{16}"),
}


def git(*args):
    return subprocess.check_output(["git", *args])


def main():
    findings = set()
    current = git("ls-files", "--cached", "--others", "--exclude-standard", "-z").split(
        b"\0"
    )
    scanned = 0
    for name in current:
        if not name:
            continue
        path = Path(name.decode())
        if not path.is_file():
            continue
        data = path.read_bytes()
        scanned += 1
        for kind, pattern in PATTERNS.items():
            if pattern.search(data):
                findings.add(("working_tree", str(path), kind))
    revisions = git("rev-list", "--all").decode().splitlines()
    blobs = {}
    for line in git("rev-list", "--objects", "--all").decode().splitlines():
        sha, _, name = line.partition(" ")
        if name:
            blobs[sha] = name
    for sha, name in blobs.items():
        if git("cat-file", "-t", sha).strip() != b"blob":
            continue
        data = git("cat-file", "blob", sha)
        for kind, pattern in PATTERNS.items():
            if pattern.search(data):
                findings.add(("history", name, kind))
    output = {
        "scanner": "high-confidence heuristic v1",
        "current_files": scanned,
        "history_commits": len(revisions),
        "findings": [
            {"scope": scope, "path": name, "type": kind}
            for scope, name, kind in sorted(findings)
        ],
        "limitations": "Does not detect every provider/key format, low-entropy passwords or revoked secrets. No values printed.",
    }
    print(json.dumps(output, indent=2))
    if findings:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
