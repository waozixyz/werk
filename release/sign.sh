#!/bin/bash
# Sign the APKs with the key from the environment and name them: sign.sh UNSIGNED SIGNED
set -euo pipefail
umask 077
app=$(cd "$(dirname "$0")/.." && pwd)
version=$(sed -n 's/^export const version = "\([0-9.]*\)";$/\1/p' "$app/version.ts")
key=$(mktemp -d)
trap 'rm -rf -- "$key"' EXIT
export WERK_RELEASE_KEYSTORE=$key/pass.jks
printf %s "$KEYSTORE_BASE64" | base64 -d > "$WERK_RELEASE_KEYSTORE"
mkdir -p "$2"
for kind in universal arm64-v8a armeabi-v7a fdroid gplay; do
    suffix=-$kind
    [ "$kind" != universal ] || suffix=
    sh "$app/packaging/android/sign.sh" "$1/$kind.apk" "$2/werk-android$suffix.apk"
    cp "$2/werk-android$suffix.apk" "$2/werk-$version$suffix.apk"
done
