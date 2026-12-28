#!/bin/sh
set -eu
cd "$(dirname "$0")"
sdk=../../../../ziran/ziran
python3 fixtures.py
"$sdk/node_modules/.bin/tsc" -p .
WERK_TEST_DIR=$(mktemp -d "${TMPDIR:-/tmp}/werk-tree.XXXXXXXX")
export WERK_TEST_DIR
trap 'rm -f "$WERK_TEST_DIR/hierarchy.xlsx"; rmdir "$WERK_TEST_DIR"' EXIT
"$sdk/ziran" run cached-tree.ts
