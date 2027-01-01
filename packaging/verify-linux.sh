#!/bin/sh
set -eu

dist="${1:-/dist}"
app_name="bes-amazon-community"
set -- "$dist/"*.deb
test "$#" -eq 1
dpkg -i "$1"
dpkg -s "$app_name" | grep -q '^Status: install ok installed$'
desktop_file="/usr/share/applications/$app_name.desktop"
test -f "$desktop_file"
grep -E '^Exec=' "$desktop_file"
BES_SELF_TEST_RESULT="/tmp/bes-deb-self-test.json" xvfb-run -a "$app_name" --no-sandbox --self-test
test -s "/tmp/bes-deb-self-test.json"
cat "/tmp/bes-deb-self-test.json"
dpkg -r "$app_name"
test ! -e "$desktop_file"

set -- "$dist/"*.AppImage
test "$#" -eq 1
work="$(mktemp -d)"
cd "$work"
"$1" --appimage-extract >/dev/null
if ! unshare -Ur true 2>/dev/null; then
  if ./squashfs-root/AppRun --self-test > /tmp/bes-appimage-sandbox.log 2>&1; then
    printf '%s\n' 'AppImage unexpectedly started without a Chromium sandbox.'
    exit 1
  fi
  grep -q 'BES Amazon needs a working Chromium sandbox' /tmp/bes-appimage-sandbox.log
fi
BES_SELF_TEST_RESULT="/tmp/bes-appimage-self-test.json" xvfb-run -a ./squashfs-root/AppRun --no-sandbox --self-test
test -s "/tmp/bes-appimage-self-test.json"
cat "/tmp/bes-appimage-self-test.json"
printf '%s\n' 'PASS: offline installed Debian package, uninstallation, and extracted AppImage.'
