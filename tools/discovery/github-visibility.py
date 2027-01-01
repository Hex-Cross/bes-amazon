#!/usr/bin/env python3
"""Capture a private baseline for an open-source project using read-only GitHub APIs."""

import argparse
import json
import os
import re
import subprocess
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode

TOPIC_QUERIES = {
    "settlement-report": '"amazon settlement" "report" in:name,description,readme',
    "offline-seller-reporting": '"amazon seller" "offline" "report" in:name,description,readme',
    "advertising-profitability": '"amazon" "ppc" "profitability" in:name,description,readme',
    "fba-product-cost": '"amazon fba" "product cost" in:name,description,readme',
}


def fetch(endpoint, paginate=False):
    args = ["gh", "api", "--hostname", "github.com", "--method", "GET"]
    if paginate:
        args.extend(["--paginate", "--slurp"])
    try:
        result = subprocess.run([*args, endpoint], check=False, capture_output=True, text=True, timeout=45)
    except (OSError, subprocess.TimeoutExpired):
        return None, "GitHub request unavailable"
    if result.returncode:
        match = re.search(r"HTTP (\d{3})", result.stderr)
        return None, ("HTTP " + match[1]) if match else "GitHub request failed"
    try:
        return json.loads(result.stdout), None
    except ValueError:
        return None, "Invalid GitHub response"


def metrics(repository, is_owner):
    value, error = fetch("repos/" + repository)
    if error:
        return {"state": "unavailable", "reason": error}
    result = {
        "state": "available",
        "visibility": value.get("visibility"),
        "stars": value["stargazers_count"],
        "forks": value["forks_count"],
        "open_issues_and_pull_requests": value["open_issues_count"],
    }
    for kind, subpath in {
        "views": "traffic/views",
        "clones": "traffic/clones",
        "referrers": "traffic/popular/referrers",
        "popular_paths": "traffic/popular/paths",
    }.items():
        reading, reason = fetch(f"repos/{repository}/{subpath}") if is_owner else (None, "Owner authentication unavailable")
        result[kind] = {"reason": reason} if reason else reading
    releases, reason = fetch(f"repos/{repository}/releases?per_page=100", paginate=True)
    result["releases"] = {"reason": reason} if reason else [
        {
            "tag": release["tag_name"],
            "prerelease": release["prerelease"],
            "assets": [{"name": asset["name"], "downloads": asset["download_count"]} for asset in release["assets"]],
        }
        for page in releases
        for release in page
        if not release["draft"]
    ]
    return result


def competition():
    rows = {}
    for label, query in TOPIC_QUERIES.items():
        payload, error = fetch("search/repositories?" + urlencode({"q": query, "per_page": 5}))
        rows[label] = {"query": query, "reason": error} if error else {
            "query": query,
            "indexed_repositories": payload["total_count"],
            "incomplete": payload["incomplete_results"],
            "first_matches": [
                {"name": repo["full_name"], "url": repo["html_url"], "stars": repo["stargazers_count"]}
                for repo in payload["items"]
            ],
        }
    return rows


def write_snapshot(directory, stamp, data):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=directory, encoding="utf-8", delete=False) as scratch:
        temporary = Path(scratch.name)
        try:
            json.dump(data, scratch, indent=2, ensure_ascii=False)
            scratch.write("\n")
            scratch.flush()
            destination = directory / (stamp + ".json")
            temporary.replace(destination)
            return destination
        finally:
            temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repository", default="hex-cross/bes-amazon")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--once-per-week", action="store_true", help="Skip if this UTC ISO week was already captured")
    args = parser.parse_args()
    if not re.fullmatch(r"[A-Za-z0-9-]+/[A-Za-z0-9_.-]+", args.repository):
        parser.error("Repository must be an owner/name pair")
    stamp = datetime.now(timezone.utc)
    key = stamp.strftime("%G-W%V" if args.once_per_week else "%Y-%m-%dT%H%M%SZ")
    if args.once_per_week and (args.output / (key + ".json")).is_file():
        return
    viewer, auth_error = fetch("user")
    login = viewer.get("login") if isinstance(viewer, dict) else None
    is_owner = bool(login) and login.casefold() == args.repository.split("/", 1)[0].casefold()
    data = {
        "collected_at_utc": stamp.isoformat(timespec="seconds"),
        "repository": args.repository,
        "owner_authenticated": is_owner,
        "authentication_error": auth_error,
        "metrics": metrics(args.repository, is_owner),
        "competition": competition(),
        "interpretation": (
            "GitHub result counts estimate indexed competition, not demand or search volume. "
            "Traffic covers a rolling 14-day window. A missing or forbidden endpoint is not zero traffic. "
            "Download counts are asset downloads, not installations or unique users."
        ),
    }
    path = write_snapshot(args.output, key, data)
    print(f"Visibility snapshot: {path} (repository metrics {data['metrics']['state']})")


if __name__ == "__main__":
    os.umask(0o077)
    main()
