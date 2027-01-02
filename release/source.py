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
SDK = 'ziran/ziran'
APP = Path(__file__).resolve().parents[1]
GUESTS = ('waozi/auth', 'waozi/taskmgr', 'kryon/clock', 'kryon/workbook')


def git(folder, *command):
    return subprocess.check_output(['git', '-C', folder, *command], text=True).strip()


def take(folder, name, commit, extra=()):
    if not re.fullmatch(r'(?:ziran|waozi|kryon)/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*', name):
        raise ValueError(f'Invalid dependency {name} at {commit}')
    revisions = [commit, *sorted(set(extra) - {commit})]
    if not all(re.fullmatch('[a-f0-9]{40}', sha) for sha in revisions):
        raise ValueError(f'Invalid revision for {name}')
    folder.mkdir(parents=True, exist_ok=True)
    git(folder, 'init', '-q')
    git(folder, 'fetch', '-q', '--depth=1', SERVER + name + '.git', *revisions)
    git(folder, 'checkout', '-q', '--detach', commit)
    for sha in revisions[1:]:
        git(folder, 'cat-file', '-e', sha + '^{tree}')
    if git(folder, 'rev-parse', 'HEAD') != commit:
        raise SystemExit(f'{name} is not at {commit}')


def package_path(name):
    if name.startswith('ziran/'):
        return f"{SDK}/modules/{name.removeprefix('ziran/')}"
    return name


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
        planned[f'{SDK}/{path}'] = name, links.pop(path)
    if links:
        raise ValueError(f'Missing SDK module URLs: {sorted(links)}')
    for name, commit in {**pins, **{k: v['commit'] for k, v in packages.items()}}.items():
        if name == 'waozi/werkzeug':
            raise ValueError('Werkzeug cannot be cached as a dependency')
        planned[package_path(name)] = name, commit
    return planned


def compiler_parts(tree, modules):
    # The compiler owns the language frontends and the shared JVM sources.
    # Resolve its sibling URLs against the same Ziran organization.
    config = configparser.ConfigParser(interpolation=None)
    config.read_string(modules)
    links = {row.split('\t')[1]: row.split()[2] for row in tree.splitlines() if row.startswith('160000 ')}
    parts = {}
    for section in config.sections():
        path = config[section]['path']
        url = config[section]['url']
        if not re.fullmatch(r'(?:frontends/[a-z0-9_-]+|shared/jvm)', path) or path not in links:
            raise ValueError(f'Invalid compiler source path {path}')
        if url.startswith('../'):
            url = SERVER + 'ziran/' + url[3:]
        if not url.startswith(SERVER + 'ziran/ziran-compiler-'):
            raise ValueError(f'Unexpected compiler source for {path}')
        parts[path] = url.removeprefix(SERVER).removesuffix('.git'), links.pop(path)
    if links:
        raise ValueError(f'Missing compiler source URLs: {sorted(links)}')
    return parts


def guest_revisions(locks):
    # Ziran installs each guest from its own exact trees, even for linked modules.
    revisions = {}
    for lock in locks:
        for name, record in lock['packages'].items():
            # Install reads the lock source before applying local links. All
            # guests live two directories below the assembled workspace root.
            if name.startswith('ziran/'):
                expected = '../../' + package_path(name)
                if record.get('source') != expected:
                    raise ValueError(f"{name} needs source {expected}, got {record.get('source')}")
            revisions.setdefault(name, set()).add(record['commit'])
    return revisions


def main():
    root = Path(sys.argv[1]).resolve()
    sdk = root / SDK
    pins = json.loads((APP / 'release/sources.json').read_text())
    take(sdk, SDK, pins.pop('ziran'))
    packages = json.loads((APP / 'ziran.lock').read_text())['packages']
    planned = dependencies(git(sdk, 'ls-tree', '-r', 'HEAD'), (sdk / '.gitmodules').read_text(), pins, packages)
    with ThreadPoolExecutor(max_workers=8) as pool:
        compiler = sdk / 'src/compiler'
        take(compiler, *planned.pop(f'{SDK}/src/compiler'))
        parts = compiler_parts(git(compiler, 'ls-tree', '-r', 'HEAD'), (compiler / '.gitmodules').read_text())
        planned.update({f'{SDK}/src/compiler/{path}': pin for path, pin in parts.items()})
        guests = [pool.submit(take, root / path, *planned.pop(path)) for path in GUESTS]
        for job in guests:
            job.result()
        extra = guest_revisions(json.loads((root / path / 'ziran.lock').read_text()) for path in GUESTS)
        jobs = [pool.submit(take, root / path, name, commit, extra.get(name, ()))
                for path, (name, commit) in planned.items()]
        for job in jobs:
            job.result()


if __name__ == '__main__':
    main()
