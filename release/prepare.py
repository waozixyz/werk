#!/usr/bin/env python3
"""Let every tool use the packages that source.py collected, and install them."""
import json
from pathlib import Path
import subprocess

from source import GUESTS, SDK, package_path

ROOT = Path(__file__).resolve().parents[3]
# The generated include lives in a cache keyed by this runner’s SDK path.
subprocess.run(["sh", "modules/oqs/prepare.sh"], cwd=ROOT / SDK, check=True)
subprocess.run(['make', 'clock-provider'], cwd=ROOT / 'waozi/werkzeug', check=True)
for name in ('waozi/werkzeug', *GUESTS):
    app = ROOT / name
    rows = ['[links]']
    for package in sorted(json.loads((app / 'ziran.lock').read_text())['packages']):
        folder = ROOT / package_path(package)
        if not folder.is_dir():
            raise SystemExit(f'{name} needs {package}')
        rows.append(f'"{package}" = "{folder}"')
    (app / 'ziran.local.toml').write_text('\n'.join(rows) + '\n')
    subprocess.run([ROOT / SDK / 'ziran', 'install'], cwd=app, check=True)
