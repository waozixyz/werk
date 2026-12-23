#!/usr/bin/env python3
"""Publish the files of a finished build as they are: publish.py FOLDER"""
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
folder = Path(sys.argv[1])
commit = os.environ['COMMIT']
version = re.search(r'"([0-9.]+)"', (ROOT / 'version.ts').read_text())[1]
sums = dict(reversed(line.split('  ')) for line in (folder / 'SHA256SUMS').read_text().splitlines())
found = {path.name: hashlib.sha256(path.read_bytes()).hexdigest() for path in folder.iterdir() if path.name != 'SHA256SUMS'}
if found != sums or len(sums) != 18:
    raise SystemExit('The files differ from SHA256SUMS')
notes = re.search(r'^## \[' + re.escape(version) + r'\][^\n]*\n(.*?)(?=^## \[|\Z)',
                  (ROOT / 'CHANGELOG.md').read_text(), re.S | re.M)[1].strip()
# Refuses a tag that already has a release, and changes none.
if subprocess.run(['gh', 'release', 'view', f'v{version}'], capture_output=True).returncode == 0:
    raise SystemExit(f'v{version} is already published')
subprocess.run(['gh', 'release', 'create', f'v{version}', '--target', commit, '--title', f'Werkzeug {version}',
                '--notes', notes, *sorted(map(str, folder.iterdir()))], check=True)
