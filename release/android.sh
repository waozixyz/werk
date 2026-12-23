#!/bin/bash
# Build the unsigned APK for the given processors: android.sh OUTPUT.apk ABI...
set -euo pipefail
app=$(cd "$(dirname "$0")/.." && pwd)
output=$(realpath -m "$1")
shift
export ZIRAN_ANDROID_ABIS="$*" ANDROID_NDK_HOME="$ANDROID_HOME/ndk/28.2.13676358"
# Workbook calculates with this engine where Gnumeric doesn't run.
export WORKBOOK_ENGINE_DIR=${WORKBOOK_ENGINE_DIR:-"$app/../../kryon/workbook/engine"}
test -f "$WORKBOOK_ENGINE_DIR/workbook__engine.c" || { echo "missing $WORKBOOK_ENGINE_DIR/workbook__engine.c" >&2; exit 1; }
cd "$app/../../ziran"
sh modules/audio/prepare-android.sh
sh modules/mldsa44/prepare-android.sh
cd "$app"
make guests taskmgr-android workbook
sh packaging/android/build.sh unsigned android.tsx "$output" "$(make -s version-code)"
