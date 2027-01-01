#!/usr/bin/env python3
"""Check the exact approved source file paths across all reachable commits."""

from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent.parent


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def paths(commit):
    records = git("ls-tree", "-rz", commit).decode("utf-8").rstrip("\0").split("\0")
    names = set()
    for record in records:
        item, name = record.split("\t", 1)
        mode, kind, _ = item.split()
        if kind != "blob" or mode not in {"100644", "100755"}:
            raise SystemExit(f"Non-regular path in {commit[:12]}: {name}")
        names.add(name)
    return names


def main():
    lines = (ROOT / "distribution/source-files.txt").read_text(encoding="utf-8").splitlines()
    if lines != sorted(set(lines)) or any(not line or line.strip() != line for line in lines):
        raise SystemExit("Source allowlist must contain sorted, unique, exact paths")
    allowed = set(lines)
    head = git("rev-parse", "HEAD").decode().strip()
    current = paths(head)
    if current != allowed:
        raise SystemExit(f"Source allowlist mismatch. Extra={sorted(current - allowed)}, missing={sorted(allowed - current)}")
    commits = git("rev-list", "--all", "HEAD").decode().splitlines()
    for commit in commits:
        extra = paths(commit) - allowed
        if extra:
            raise SystemExit(f"Unexpected source paths in history {commit[:12]}: {sorted(extra)}")
    print(f"PASS source scope for {len(current)} files across {len(commits)} reachable commits")


if __name__ == "__main__":
    main()
