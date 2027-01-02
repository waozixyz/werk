"""Keep release intent separate from development versions and undated notes."""
from datetime import date
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
GITEA = 'https://git.waozi.xyz/waozi/werkzeug.git'
VERSION = r'(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)'
HEADING = re.compile(rf'^## \[({VERSION})\](?: - (\d{{4}}-\d{{2}}-\d{{2}}))?$', re.M)


def app_version(root=ROOT):
    return re.fullmatch(rf'export const version = "({VERSION})";', (root / 'version.ts').read_text().strip())[1]


def release_notes(text, version):
    heading = HEADING.search(text)
    if not heading or heading[1] != version or not heading[2]:
        raise ValueError(f'Expected a dated changelog entry for {version}')
    date.fromisoformat(heading[2])
    notes = re.split(r'^## ', text[heading.end():], maxsplit=1, flags=re.M)[0].strip()
    if not notes:
        raise ValueError('Missing release notes')
    return notes


def new_tag(previous, current, version, retry=''):
    heading = HEADING.search(current)
    old = HEADING.search(previous)
    # A corrected release can be requested again before its tag exists. The
    # workflow's non-forced push can never replace an existing tag.
    if retry and retry != 'v' + version:
        raise ValueError('Release-As must match the application version')
    if not retry and (not heading or not heading[2] or (old and old[2] and old[1] == heading[1])):
        return ''
    release_notes(current, version)
    if old and tuple(map(int, version.split('.'))) < tuple(map(int, old[1].split('.'))):
        raise ValueError('Release version went backwards')
    return 'v' + version


def android_code(makefile):
    return int(re.search(r'^VERSION_CODE \?= ([0-9]+)$', makefile, re.M)[1])


def update_version(root):
    changelog = (root / 'CHANGELOG.md').read_text()
    version = HEADING.search(changelog)[1]
    release_notes(changelog, version)
    old = app_version(root)
    if old == version:
        return
    if tuple(map(int, version.split('.'))) < tuple(map(int, old.split('.'))):
        raise ValueError('Version went backwards')
    makefile = (root / 'Makefile').read_text()
    code = android_code(makefile)
    (root / 'Makefile').write_text(makefile.replace(f'VERSION_CODE ?= {code}', f'VERSION_CODE ?= {code + 1}'))
    (root / 'version.ts').write_text(f'export const version = "{version}";\n')


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT, text=True).strip()


def verify_tag():
    version = app_version()
    ref = 'refs/tags/v' + version
    source = os.getenv('GITHUB_REF')
    master = source == 'refs/heads/master' and os.getenv('RELEASE_TAG') == 'v' + version
    if (os.getenv('GITHUB_REPOSITORY'), os.getenv('GITHUB_EVENT_NAME')) != (
            'waozixyz/werk', 'push') or not (master or source == ref):
        raise ValueError('Expected a dated master release or its matching tag push')
    if master:
        ref = source
    notes = release_notes((ROOT / 'CHANGELOG.md').read_text(), version)
    commit = git('rev-parse', 'HEAD')
    if commit != os.environ['GITHUB_SHA']:
        raise ValueError('Checkout differs from the triggering commit')
    for remote in (GITEA, 'origin'):
        refs = {name: sha for sha, name in (row.split() for row in git('ls-remote', remote, ref, ref + '^{}').splitlines())}
        if refs.get(ref + '^{}', refs.get(ref)) != commit:
            raise ValueError(f'{ref} does not identify the built commit on {remote}')
    return version, notes


if __name__ == '__main__':
    changelog = (ROOT / 'CHANGELOG.md').read_text()
    if sys.argv[1] == 'update':
        update_version(ROOT)
    elif sys.argv[1] == 'new-tag':
        retry = git('log', '-1', '--format=%(trailers:key=Release-As,valueonly)')
        tag = new_tag(git('show', 'HEAD^:CHANGELOG.md'), changelog, app_version(), retry)
        if tag and git('show', 'HEAD^:version.ts') != (ROOT / 'version.ts').read_text().strip():
            if android_code((ROOT / 'Makefile').read_text()) <= android_code(git('show', 'HEAD^:Makefile')):
                raise ValueError('New releases require an increased Android version code')
        print(tag)
    elif sys.argv[1] == 'verify':
        verify_tag()
    else:
        raise SystemExit('Expected update, new-tag or verify')
