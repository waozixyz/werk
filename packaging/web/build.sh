#!/bin/sh
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")/../../../../ziran" && pwd)
host=$root/../kryon/workbook/src
export EMCC_CFLAGS="${EMCC_CFLAGS:-} -sSTACK_SIZE=16777216 --pre-js=$host/objects/xml.js --pre-js=$host/browser-ods.js --pre-js=$host/browser-host.js"
exec "$root/ziran" build web.tsx --target web -o "$1"
