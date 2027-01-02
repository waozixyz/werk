#!/usr/bin/env python3
"""Publish only the verified files of the current tag run."""
import os
from pathlib import Path
import subprocess
import sys

from assets import digest, names
from version import git, verify_tag


def verify_files(folder):
    expected = names | {'appcast.json'}
    if {path.name for path in folder.iterdir()} != expected | {'SHA256SUMS'}:
        raise ValueError('Unexpected release contents')
    lines = [f'{digest(folder / name)}  {name}' for name in sorted(expected)]
    if lines != (folder / 'SHA256SUMS').read_text().splitlines():
        raise ValueError('The files differ from SHA256SUMS')


def publish(folder):
    verify_files(folder)
    version, notes = verify_tag()
    tag = f'v{version}'
    if subprocess.run(['gh', 'release', 'view', tag], capture_output=True).returncode == 0:
        raise SystemExit(f'{tag} is already published')
    # Tag validation above binds the review request to the built commit.
    review = git('log', '-1', '--format=%(trailers:key=Release-Draft,valueonly)')
    if review not in ('', 'true'):
        raise ValueError('Release-Draft must be true or omitted')
    if os.getenv('GITHUB_REF') == 'refs/heads/master':
        # Only the final job has write permission. Never replace a different tag.
        subprocess.run(['gh', 'api', '--method', 'POST', 'repos/{owner}/{repo}/git/refs',
                        '-f', 'ref=refs/tags/' + tag, '-f', 'sha=' + os.environ['GITHUB_SHA']], check=True)
    flags = ['--draft'] if review else []
    subprocess.run(['gh', 'release', 'create', tag, '--verify-tag', *flags, '--title', f'Werkzeug {version}',
                    '--notes', notes, *sorted(map(str, folder.iterdir()))], check=True)


if __name__ == '__main__':
    publish(Path(sys.argv[1]))
