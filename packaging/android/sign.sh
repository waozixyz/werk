#!/bin/sh
# Sign an APK with the original Pass key and refuse any other: sign.sh UNSIGNED.apk SIGNED.apk
set -eu
: "${WERK_RELEASE_KEYSTORE:?Set WERK_RELEASE_KEYSTORE to the original Pass keystore}"
: "${KEY_ALIAS:?Set KEY_ALIAS to the original Pass key alias}"
: "${KEYSTORE_PASSWORD:?Set KEYSTORE_PASSWORD in the environment}"
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
expected=1ac82db5bc8f742b8161fdd7083cefc16b39524dce7d103a7eb7f1ee19589c2d
# Reject a misconfigured alias before signing even the first APK. Hash the
# encoded public certificate, independent of keytool's locale and text format.
keytool -exportcert -keystore "$WERK_RELEASE_KEYSTORE" -alias "$KEY_ALIAS" \
    -storepass:env KEYSTORE_PASSWORD -file "$scratch/signer.der"
digest=$(sha256sum "$scratch/signer.der")
if [ "${digest%% *}" != "$expected" ]; then
    echo "Configured certificate SHA-256 ${digest%% *} differs from public Pass SHA-256 $expected. No APK signed." >&2
    exit 1
fi
sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/Android/Sdk}}
tools=$(ls -d "$sdk"/build-tools/* 2>/dev/null | sort -V | tail -1)
test -x "$tools/apksigner"
"$tools/apksigner" sign --ks "$WERK_RELEASE_KEYSTORE" --ks-key-alias "$KEY_ALIAS" \
    --ks-pass env:KEYSTORE_PASSWORD --key-pass env:KEYSTORE_PASSWORD \
    --out "$scratch/signed.apk" "$1"
result=$("$tools/apksigner" verify --print-certs "$scratch/signed.apk")
actual=$(printf '%s\n' "$result" | awk '/^Signer #[0-9]+ certificate SHA-256 digest:/{print $NF}')
if [ "$actual" != "$expected" ]; then
    echo 'The APK was signed with a different certificate from the original Pass release.' >&2
    exit 1
fi
mv -f -- "$scratch/signed.apk" "$2"
