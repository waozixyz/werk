#!/bin/sh
set -eu

if [ "$#" -ne 5 ]; then
    echo "usage: $0 debug|unsigned|signed ENTRY OUTPUT.apk VERSION_CODE VERSION_NAME" >&2
    exit 2
fi
edition=$1
entry=$(realpath "$2")
output=$(realpath -m "$3")
version_code=$4
version_name=$5
case "$edition" in
    debug | unsigned | signed) ;;
    *) echo 'Select debug, unsigned or signed.' >&2; exit 2 ;;
esac
case "$version_code" in
    '' | *[!0-9]*) echo 'Version code must be a positive integer.' >&2; exit 2 ;;
esac
if [ "$version_code" -le 22 ] || [ -z "$version_name" ]; then
    echo 'Specify a version name and a code above the last legacy build (22).' >&2
    exit 2
fi

here=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
root=$(CDPATH='' cd -- "$here/../../../../.." && pwd)
build=${ZIRAN_ANDROID_BUILD:-"$root/build/werkzeug-android"}
mkdir -p -- "$(dirname -- "$output")"

signing=unsigned
apk=$output
case "$edition" in
    debug) signing=debug ;;
    signed)
        : "${WERK_RELEASE_KEYSTORE:?Set WERK_RELEASE_KEYSTORE to the original Pass keystore}"
        : "${KEY_ALIAS:?Set KEY_ALIAS to the original Pass key alias}"
        : "${KEYSTORE_PASSWORD:?Set KEYSTORE_PASSWORD in the environment}"
        sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/Android/Sdk}}
        tools=$(ls -d "$sdk"/build-tools/* 2>/dev/null | sort -V | tail -1)
        test -x "$tools/apksigner"
        scratch=$(mktemp -d)
        trap 'rm -rf -- "$scratch"' EXIT
        apk=$scratch/unsigned.apk
        ;;
esac

ZIRAN_ANDROID_BUILD="$build" \
ZIRAN_ANDROID_APK="$apk" \
ZIRAN_ANDROID_MANIFEST="$here/AndroidManifest.xml" \
ZIRAN_ANDROID_RES="$here/res" \
ZIRAN_ANDROID_PACKAGE=xyz.waozi.pass \
ZIRAN_ANDROID_TARGET_SDK=36 \
ZIRAN_ANDROID_VERSION_CODE="$version_code" \
ZIRAN_ANDROID_VERSION_NAME="$version_name" \
ZIRAN_ANDROID_SIGNING="$signing" \
    "$root/android/build.sh" build "$entry"

if [ "$edition" = signed ]; then
    "$tools/apksigner" sign --ks "$WERK_RELEASE_KEYSTORE" --ks-key-alias "$KEY_ALIAS" \
        --ks-pass env:KEYSTORE_PASSWORD --key-pass env:KEYSTORE_PASSWORD \
        --out "$scratch/signed.apk" "$apk"
    expected=1ac82db5bc8f742b8161fdd7083cefc16b39524dce7d103a7eb7f1ee19589c2d
    result=$("$tools/apksigner" verify --print-certs "$scratch/signed.apk")
    actual=$(printf '%s\n' "$result" | awk '/^Signer #[0-9]+ certificate SHA-256 digest:/{print $NF}')
    if [ "$actual" != "$expected" ]; then
        echo 'The APK was signed with a different certificate from the original Pass release.' >&2
        exit 1
    fi
    mv -f -- "$scratch/signed.apk" "$output"
    echo "built $output"
fi
