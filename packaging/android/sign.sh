#!/bin/sh
# Sign an APK with the original Pass key and refuse any other: sign.sh UNSIGNED.apk SIGNED.apk
set -eu
: "${WERK_RELEASE_KEYSTORE:?Set WERK_RELEASE_KEYSTORE to the original Pass keystore}"
: "${KEY_ALIAS:?Set KEY_ALIAS to the original Pass key alias}"
: "${KEYSTORE_PASSWORD:?Set KEYSTORE_PASSWORD in the environment}"
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
verify=$(dirname "$0")/apk_signer.py
# Reject a misconfigured alias before signing even the first APK. Hash the
# encoded public certificate, independent of keytool's locale and text format.
keytool -exportcert -keystore "$WERK_RELEASE_KEYSTORE" -alias "$KEY_ALIAS" \
    -storepass:env KEYSTORE_PASSWORD -file "$scratch/signer.der"
python3 "$verify" --certificate "$scratch/signer.der"
sdk=${ANDROID_SDK_ROOT:-${ANDROID_HOME:-$HOME/Android/Sdk}}
tools=$(ls -d "$sdk"/build-tools/* 2>/dev/null | sort -V | tail -1)
test -x "$tools/apksigner"
"$tools/apksigner" sign --ks "$WERK_RELEASE_KEYSTORE" --ks-key-alias "$KEY_ALIAS" \
    --ks-pass env:KEYSTORE_PASSWORD --key-pass env:KEYSTORE_PASSWORD \
    --out "$scratch/signed.apk" "$1"
PATH="$tools:$PATH" python3 "$verify" --apk "$scratch/signed.apk"
mv -f -- "$scratch/signed.apk" "$2"
