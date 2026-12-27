#!/usr/bin/env python3
"""Collect the pinned dependencies on a clean CI runner. Package Werkzeug separately."""
from concurrent.futures import ThreadPoolExecutor
import configparser
import json
from pathlib import Path
import re
import subprocess
import sys

SERVER = 'https://git.waozi.xyz/'
APP = Path(__file__).resolve().parents[1]


def git(folder, *command):
    return subprocess.check_output(['git', '-C', folder, *command], text=True).strip()


def take(folder, name, commit):
    if not re.fullmatch(r'(?:ziran|waozi|kryon)/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*', name) or not re.fullmatch('[a-f0-9]{40}', commit):
        raise ValueError(f'Invalid dependency {name} at {commit}')
    folder.mkdir(parents=True, exist_ok=True)
    git(folder, 'init', '-q')
    git(folder, 'fetch', '-q', '--depth=1', SERVER + name + '.git', commit)
    git(folder, 'checkout', '-q', '--detach', 'FETCH_HEAD')
    if git(folder, 'rev-parse', 'HEAD') != commit:
        raise SystemExit(f'{name} is not at {commit}')


def dependencies(tree, modules, pins, packages):
    # Resolve overrides before fetching. A module can be newer than the SDK itself.
    links = {row.split('\t')[1]: row.split()[2] for row in tree.splitlines() if row.startswith('160000 ')}
    config = configparser.ConfigParser(interpolation=None)
    config.read_string(modules)
    planned = {}
    for section in config.sections():
        path = config[section]['path']
        if path not in links or path.startswith('/') or '..' in path.split('/'):
            raise ValueError(f'Invalid SDK module path {path}')
        name = config[section]['url'].removeprefix(SERVER).removesuffix('.git')
        planned['ziran/' + path] = name, links.pop(path)
    if links:
        raise ValueError(f'Missing SDK module URLs: {sorted(links)}')
    for name, commit in {**pins, **{k: v['commit'] for k, v in packages.items()}}.items():
        if name == 'waozi/werkzeug':
            raise ValueError('Werkzeug cannot be cached as a dependency')
        path = 'ziran/modules/' + name[6:] if name.startswith('ziran/') else name
        planned[path] = name, commit
    return planned


def main():
    root = Path(sys.argv[1]).resolve()
    sdk = root / 'ziran'
    pins = json.loads((APP / 'release/sources.json').read_text())
    take(sdk, 'ziran/ziran', pins.pop('ziran'))
    packages = json.loads((APP / 'ziran.lock').read_text())['packages']
    planned = dependencies(git(sdk, 'ls-tree', '-r', 'HEAD'), (sdk / '.gitmodules').read_text(), pins, packages)
    with ThreadPoolExecutor(max_workers=8) as pool:
        jobs = [pool.submit(take, root / path, name, commit) for path, (name, commit) in planned.items()]
        for job in jobs:
            job.result()


if __name__ == '__main__':
    main()
