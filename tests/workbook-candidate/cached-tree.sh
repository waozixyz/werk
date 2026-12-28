#!/bin/sh
set -eu
cd "$(dirname "$0")"
sdk=../../../../ziran/ziran
python3 fixtures.py
"$sdk/node_modules/.bin/tsc" -p .
python3 ../workbook-lock.py
cd ../..
python3 - <<'PYTHON'
import os
import subprocess
import tempfile

with tempfile.TemporaryDirectory(prefix='werk-tree-') as folder:
    subprocess.run(['../../ziran/ziran/ziran', 'run', 'tests/workbook-cached-tree.ts'],
                   env=dict(os.environ, WERK_TEST_DIR=folder), check=True)
PYTHON
