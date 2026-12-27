#!/bin/bash
# Build and pack Werkzeug and the pass command for this computer's processor.
# Usage: linux.sh OUTPUT, in the folder that source.py filled and prepare.py installed.
set -euo pipefail
umask 022
app=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$1"
out=$(cd "$1" && pwd)
cd "$app"
machine=$(uname -m)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
# Accounts use ML-DSA, which OpenSSL has since 3.5, and live updates use the WebSockets
# of curl since 8.11. Ubuntu 24.04 has neither.
fetch() { # address, SHA-256, folder
    mkdir "$3"
    curl -fsSL --retry 3 "$1" -o "$3.tar"
    echo "$2  $3.tar" | sha256sum -c -
    tar -xf "$3.tar" --strip-components=1 -C "$3"
}
fetch https://github.com/openssl/openssl/releases/download/openssl-3.5.10/openssl-3.5.10.tar.gz \
    809c73022dfbda5dc7c6c6908cb838d59cbbace61c02f4e6b5cbf0b3c456ca03 "$work/ssl"
(cd "$work/ssl" && ./Configure --prefix="$work/own" --libdir=lib no-tests no-docs > /dev/null &&
    make -s -j"$(nproc)" build_sw > /dev/null && make -s install_sw > /dev/null)
export PKG_CONFIG_PATH="$work/own/lib/pkgconfig" LD_LIBRARY_PATH="$work/own/lib"
fetch https://curl.se/download/curl-8.24.0.tar.xz \
    fc2186817a3966cc99567da5d7284bcd5ed0538d654a634f666ebeeeebe4b174 "$work/curl"
(cd "$work/curl" && ./configure --prefix="$work/own" --libdir="$work/own/lib" \
    --with-openssl="$work/own" --with-ca-bundle=/etc/ssl/certs/ca-certificates.crt --enable-websockets \
    --disable-static --disable-docs > /dev/null &&
    make -s -j"$(nproc)" > /dev/null && make -s install > /dev/null)

make linux
WERK_TEST_LIBRARY_PATH="$work/own/lib" make test-repeat-upgrade
curl -fsSL --retry 3 "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-$machine.AppImage" -o "$work/appimagetool"
chmod +x "$work/appimagetool"
PATH="$work:$PATH" bash release/stage-linux.sh "$out"
