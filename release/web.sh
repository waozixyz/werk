#!/bin/bash
# Build the website, the browser app on its own and the portable image: web.sh OUTPUT
set -euo pipefail
app=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$1"
out=$(cd "$1" && pwd)
cd "$app"
make site all
cp build/werkzeug-site.zip "$out/werk-web.zip"
../../ziran/ziran/ziran inspect build/werkzeug.zx > /dev/null
cp build/werkzeug.zx "$out/werk.zx"
python3 release/html5.py build/werkzeug-site.zip "$out/werk-html5.zip"
