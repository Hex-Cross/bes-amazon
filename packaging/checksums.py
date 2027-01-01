#!/usr/bin/env python3
"""Write SHA256SUMS for installers and matching PHP source archives."""

from hashlib import sha256
from pathlib import Path
import sys

directory = Path(sys.argv[1]) if len(sys.argv) == 2 else Path("dist")
installers = sorted(
    entry for entry in directory.iterdir()
    if entry.is_file() and (
        entry.suffix in {".AppImage", ".deb", ".dmg", ".exe"}
        or entry.match("php-*.tar.xz")
    )
)
if not installers:
    raise SystemExit(f"No installer files in {directory}")
with (directory / "SHA256SUMS").open("w", encoding="utf-8", newline="\n") as manifest:
    for installer in installers:
        with installer.open("rb") as file:
            manifest.write(f"{sha256(file.read()).hexdigest()}  {installer.name}\n")
