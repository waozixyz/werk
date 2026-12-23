#!/usr/bin/env python3
"""Let every tool use the packages that source.py collected, and install them."""
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[3]
subprocess.run(['make', 'clock-provider'], cwd=ROOT / 'waozi/werkzeug', check=True)
for name in ('waozi/werkzeug', 'waozi/auth', 'waozi/taskmgr', 'kryon/clock', 'kryon/workbook'):
    app = ROOT / name
    rows = ['[links]']
    for package in sorted(json.loads((app / 'ziran.lock').read_text())['packages']):
        folder = ROOT / ('ziran/modules/' + package[6:] if package.startswith('ziran/') else package)
        if not folder.is_dir():
            raise SystemExit(f'{name} needs {package}')
        rows.append(f'"{package}" = "{folder}"')
    (app / 'ziran.local.toml').write_text('\n'.join(rows) + '\n')
    subprocess.run([ROOT / 'ziran/ziran', 'install'], cwd=app, check=True)
