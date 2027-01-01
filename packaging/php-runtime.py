#!/usr/bin/env python3
"""Prepare an official, checksum-pinned PHP CLI runtime for desktop packaging."""

import argparse
from hashlib import sha256
from pathlib import Path
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
from urllib.request import urlopen
from zipfile import ZipFile

PHP_VERSION = "8.5.14"
SOURCE = {
    "url": f"https://www.php.net/distributions/php-{PHP_VERSION}.tar.xz",
    "sha256": "1aa2b57cb65747377cb76c54c21780b6fb5b1906af431f8e2812e5ab3435e17e",
}
WINDOWS = {
    "url": (
        "https://downloads.php.net/~windows/releases/archives/"
        f"php-{PHP_VERSION}-nts-Win32-vs17-x64.zip"
    ),
    "sha256": "4cebe0d74f4945e2713062466d5d7cd32c50868ea38bc5606fe95360d582d8ae",
}
WINDOWS_FILES = (
    "php.exe",
    "php8.dll",
    "ext/php_fileinfo.dll",
    "ext/php_mbstring.dll",
    "license.txt",
    "readme-redist-bins.txt",
    "extras/sbom/php.cdx.json",
    "extras/sbom/php.spdx.json",
    "extras/sbom/php.openvex.json",
)
NOTICES = (
    "LICENSE",
    "README.REDIST.BINS",
    "TSRM/LICENSE",
    "Zend/LICENSE",
    "Zend/asm/LICENSE",
    "ext/date/lib/LICENSE.rst",
    "ext/bcmath/libbcmath/LICENSE",
    "ext/fileinfo/libmagic/LICENSE",
    "ext/lexbor/LICENSE",
    "ext/lexbor/NOTICE",
    "ext/mbstring/libmbfl/LICENSE",
    "ext/opcache/jit/ir/LICENSE",
    "ext/standard/libavifinfo/LICENSE",
    "ext/uri/uriparser/COPYING.BSD-3-Clause",
    "ext/uri/uriparser/include/uriparser/COPYING",
    "ext/uri/uriparser/src/COPYING",
)


def archive_path(metadata: dict[str, str], cache: Path) -> Path:
    filename = metadata["url"].rsplit("/", maxsplit=1)[1]
    target = cache / filename
    if not target.is_file():
        cache.mkdir(exist_ok=True, parents=True)
        with tempfile.NamedTemporaryFile(dir=cache, delete=False) as file:
            downloaded = Path(file.name)
        try:
            with urlopen(metadata["url"], timeout=60) as source, downloaded.open("wb") as file:
                shutil.copyfileobj(source, file)
            verify_archive(downloaded, metadata)
            downloaded.replace(target)
        finally:
            downloaded.unlink(missing_ok=True)

    verify_archive(target, metadata)
    return target


def verify_archive(archive: Path, metadata: dict[str, str]) -> None:
    with archive.open("rb") as file:
        digest = sha256()
        while chunk := file.read(1024 * 1024):
            digest.update(chunk)
        if digest.hexdigest() != metadata["sha256"]:
            raise SystemExit(f"PHP archive SHA-256 mismatch: {archive.name}")


def extract_notices(archive: Path, output: Path) -> None:
    with tarfile.open(archive) as source:
        for relative in NOTICES:
            destination = output / "notices" / relative
            destination.parent.mkdir(exist_ok=True, parents=True)
            member = source.extractfile(f"php-{PHP_VERSION}/{relative}")
            if member is None:
                raise SystemExit(f"Missing runtime notice: {relative}")
            with member, destination.open("wb") as file:
                shutil.copyfileobj(member, file)


def prepare_windows(archive: Path, output: Path) -> None:
    with ZipFile(archive) as source:
        for item in WINDOWS_FILES:
            source.extract(item, output)
    (output / "SOURCE.txt").write_text(
        f"Prebuilt PHP {PHP_VERSION} NTS x64 for Windows\n"
        f"Archive {WINDOWS['url']}\nSHA-256 {WINDOWS['sha256']}\n"
        f"Matching source {SOURCE['url']}\nSHA-256 {SOURCE['sha256']}\n"
        "Microsoft Visual C++ v14 x64 Redistributable required by upstream build.\n",
        encoding="utf-8",
    )


def gcc_runtime_notices(output: Path) -> str:
    major = subprocess.check_output(["gcc", "-dumpversion"], text=True).strip()
    version = subprocess.check_output(["dpkg-query", "-W", f"libgcc-{major}-dev"], text=True).strip()
    notices = output / "notices" / "gcc-runtime"
    notices.mkdir()
    shutil.copy2(Path(f"/usr/share/doc/libgcc-{major}-dev/copyright"), notices / "Copyright-and-runtime-exception.txt")
    shutil.copy2(Path("/usr/share/common-licenses/GPL-3"), notices / "GPL-3.txt")
    return version


def prepare_unix(archive: Path, output: Path, jobs: int, static_libgcc: bool) -> None:
    flags = [
        "--disable-all",
        "--enable-cli",
        "--disable-cgi",
        "--disable-phpdbg",
        "--enable-fileinfo",
        "--enable-mbstring",
        "--disable-mbregex",
        "--without-pear",
    ]
    environment = os.environ.copy()
    gcc_runtime_note = ""
    if static_libgcc:
        environment["LDFLAGS"] = (environment.get("LDFLAGS", "") + " -static-libgcc").strip()
        gcc_runtime_note = f"Statically linked GCC runtime: {gcc_runtime_notices(output)}\n"

    with tempfile.TemporaryDirectory(prefix="bes-php-") as work:
        with tarfile.open(archive) as source:
            source.extractall(work, filter="data")
        source_directory = Path(work) / f"php-{PHP_VERSION}"
        subprocess.run(["./configure", *flags], cwd=source_directory, env=environment, check=True)
        subprocess.run(["make", "-j", str(jobs), "sapi/cli/php"], cwd=source_directory, env=environment, check=True)
        php = output / "php"
        shutil.copy2(source_directory / "sapi/cli/php", php)
        subprocess.run(["strip", str(php)], check=True)
        extension_check = (
            'exit(PHP_INT_SIZE === 8 && extension_loaded("fileinfo") '
            '&& extension_loaded("mbstring") ? 0 : 1);'
        )
        subprocess.run([str(php), "-n", "-r", extension_check], check=True)
    (output / "SOURCE.txt").write_text(
        f"PHP {PHP_VERSION} minimal CLI from upstream source archive\n"
        f"Source {SOURCE['url']}\nSHA-256 {SOURCE['sha256']}\n"
        f"Configure flags {' '.join(flags)}\n"
        f"LDFLAGS {environment.get('LDFLAGS', '')}\n{gcc_runtime_note}",
        encoding="utf-8",
    )


def main() -> None:
    script_directory = Path(__file__).resolve().parent
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--target", choices=["unix", "windows"])
    mode.add_argument("--source-only", action="store_true", help="Download and verify the matching PHP source archive")
    parser.add_argument("--output", type=Path, default=script_directory / "runtime" / "php")
    parser.add_argument("--cache", type=Path, default=script_directory / ".cache")
    parser.add_argument("--jobs", type=int, default=2)
    parser.add_argument("--linux-static-libgcc", action="store_true", help="Use the GCC runtime from the Ubuntu packaging image")
    args = parser.parse_args()

    archive = archive_path(SOURCE, args.cache.resolve())
    if args.source_only:
        print(archive)
        return

    output = args.output.resolve()
    if output.exists():
        parser.error(f"Select an empty output location. This path already exists: {output}")
    if args.linux_static_libgcc and (args.target != "unix" or not sys.platform.startswith("linux")):
        parser.error("--linux-static-libgcc requires a Linux Unix target.")
    if args.jobs < 1 or args.jobs > 8:
        parser.error("Use between one and eight compiler jobs.")
    output.parent.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(prefix=".php-", dir=output.parent) as build:
        prepared = Path(build) / "php"
        prepared.mkdir()
        extract_notices(archive, prepared)
        if args.target == "windows":
            prepare_windows(archive_path(WINDOWS, args.cache.resolve()), prepared)
        else:
            if not sys.platform.startswith(("linux", "darwin")):
                parser.error("Prepare the Unix runtime on macOS or Linux.")
            prepare_unix(archive, prepared, args.jobs, args.linux_static_libgcc)
        prepared.rename(output)
    print(f"Prepared PHP {PHP_VERSION} runtime in {output}")


if __name__ == "__main__":
    main()
