#!/bin/bash
# Compare every signed edition to the last public Pass-compatible APK.
set -euo pipefail
app=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
curl --fail --silent --show-error --location --retry 3 --proto '=https' \
    https://github.com/waozixyz/werk/releases/download/v0.4.7/werk-0.4.7.apk -o "$tmp/base.apk"
printf '%s  %s\n' f86f22f6d8d011d8f5342d546265ccae301a004d2af78a9603af46ac2757a1cc "$tmp/base.apk" | sha256sum -c -
version=$(python3 -B -c 'import sys; sys.path.insert(0, sys.argv[1]); import version; print(version.app_version())' "$app/release")
code=$(make -s -C "$app" version-code)
for suffix in '' -arm64-v8a -armeabi-v7a -fdroid -gplay; do
    apk="$1/werk-android$suffix.apk"
    cmp "$apk" "$1/werk-$version$suffix.apk"
    python3 "$app/tests/signed-upgrade.py" "$tmp/base.apk" "$apk" --version "$version" --code "$code"
done
