#!/bin/bash
# Build the unsigned APK for the given processors: android.sh OUTPUT.apk ABI...
set -euo pipefail
app=$(cd "$(dirname "$0")/.." && pwd)
output=$(realpath -m "$1")
shift
export ZIRAN_ANDROID_ABIS="$*" ANDROID_NDK_HOME="$ANDROID_HOME/ndk/28.2.13676358"
cd "$app/../../ziran/ziran"
sh modules/audio/prepare-android.sh
sh modules/mldsa44/prepare-android.sh
cd "$app"
make guests taskmgr-android workbook
sh packaging/android/build.sh unsigned android.tsx "$output" "$(make -s version-code)"
# Check both sides of the ABI selection before handing the file to the signer.
python3 - "$output" "$@" <<'PY'
import sys
import zipfile

with zipfile.ZipFile(sys.argv[1]) as apk:
    abis = {path.split('/')[1] for path in apk.namelist() if path.startswith('lib/') and path.endswith('.so')}
    if abis != set(sys.argv[2:]) or 'AndroidManifest.xml' not in apk.namelist() or apk.testzip():
        raise SystemExit(f'Invalid APK or unexpected native architectures: {sorted(abis)}')
PY
if [[ ${ZIRAN_ANDROID_EDITION:-standard} == gplay ]]; then
    python3 ../../ziran/ziran/android/check-google-free.py --expect-google "$output"
else
    python3 ../../ziran/ziran/android/check-google-free.py --source packaging/android "$output"
fi
