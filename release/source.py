#!/usr/bin/env python3
"""Collect the fixed revisions of everything Werkzeug is built from in one folder.

Usage: source.py FOLDER

The SDK and the tools without an entry in ziran.lock come from sources.json, all other
packages from the lock. The folders lie next to each other as in the shared checkout.
"""
import json
from pathlib import Path
import subprocess
import sys

SERVER = 'https://git.waozi.xyz/'
APP = Path(__file__).resolve().parents[1]


def git(folder, *command):
    return subprocess.run(['git', '-C', folder, *command], check=True, capture_output=True, text=True).stdout.strip()


def take(folder, name, commit):
    """Check out COMMIT of the repository NAME in FOLDER, without its history."""
    if not (folder / '.git').exists():
        folder.mkdir(parents=True, exist_ok=True)
        git(folder, 'init', '-q')
    git(folder, 'fetch', '-q', '--depth=1', SERVER + name + '.git', commit)
    git(folder, 'checkout', '-q', '--detach', 'FETCH_HEAD')
    if git(folder, 'rev-parse', 'HEAD') != commit:
        raise SystemExit(f'{name} is not at {commit}')


def main():
    root = Path(sys.argv[1]).resolve()
    pins = json.loads((APP / 'release/sources.json').read_text())
    sdk = root / 'ziran'
    take(sdk, 'ziran/ziran', pins.pop('ziran'))
    for commit in pins.pop('ziran-fixes'):
        # Only the program's part of a later commit; its tests and notes may need newer files.
        git(sdk, 'fetch', '-q', '--depth=2', SERVER + 'ziran/ziran.git', commit)
        change = subprocess.run(['git', '-C', sdk, 'diff', '--binary', commit + '~1', commit, '--', 'src'],
                                check=True, capture_output=True).stdout
        subprocess.run(['git', '-C', sdk, 'apply', '-'], input=change, check=True)
    git(sdk, 'submodule', 'update', '-q', '--init', '--depth=1', '--jobs=8')
    for name, record in json.loads((APP / 'ziran.lock').read_text())['packages'].items():
        if not name.startswith('ziran/'):
            pins[name] = record['commit']
        elif git(sdk / 'modules' / name[6:], 'rev-parse', 'HEAD') != record['commit']:
            # A fix that came after the SDK revision.
            take(sdk / 'modules' / name[6:], name, record['commit'])
    for name, commit in pins.items():
        take(root / name, name, commit)
    app = root / 'waozi/werkzeug'
    app.mkdir(parents=True)
    archive = subprocess.run(['git', '-C', APP, 'archive', 'HEAD'], check=True, capture_output=True).stdout
    subprocess.run(['tar', '-x', '-C', app], input=archive, check=True)


main()
