#!/bin/bash
# Build the website, the browser app on its own and the portable image: web.sh OUTPUT
set -euo pipefail
app=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$1"
out=$(cd "$1" && pwd)
cd "$app"
# Workbook calculates with this engine where Gnumeric doesn't run.
export WORKBOOK_ENGINE_DIR=${WORKBOOK_ENGINE_DIR:-"$app/../../kryon/workbook/engine"}
test -f "$WORKBOOK_ENGINE_DIR/workbook__engine.c" || { echo "missing $WORKBOOK_ENGINE_DIR/workbook__engine.c" >&2; exit 1; }
make site all
cp build/werkzeug-site.zip "$out/werk-web.zip"
../../ziran/ziran inspect build/werkzeug.zx > /dev/null
cp build/werkzeug.zx "$out/werk.zx"
python3 release/html5.py build/werkzeug-site.zip "$out/werk-html5.zip"
