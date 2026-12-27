#!/bin/sh
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")/../../../../ziran/ziran" && pwd)
host=$root/../../kryon/workbook/src
image=$(dirname "$1")/werkzeug-browser.zx
"$root/ziran" build web.tsx --target zx -o "$image"
export EMCC_CFLAGS="${EMCC_CFLAGS:-} -sSTACK_SIZE=16777216 --post-js=$host/browser-host.js"
exec "$root/ziran" build "$image" --target web -o "$1"
