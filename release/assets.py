#!/usr/bin/env python3
"""Check the files of a release and add appcast.json and SHA256SUMS: assets.py FOLDER"""
import datetime
import hashlib
import json
from pathlib import Path
import sys

from version import ROOT, app_version, release_notes

PAGE = 'https://github.com/waozixyz/werk/releases/'
version = app_version()
channels = {'appimage-amd64': f'werk-{version}-x86_64.AppImage', 'appimage-arm64': f'werk-{version}-aarch64.AppImage',
            'deb': f'werk_{version}_amd64.deb', 'tarball': 'werk-linux-amd64.tar.gz'}
names = {*channels.values(), f'werk_{version}_arm64.deb', 'werk-linux-arm64.tar.gz', 'pass-cli-linux-amd64.tar.gz',
         'pass-cli-linux-arm64.tar.gz', 'werk-web.zip', 'werk-html5.zip', 'werk.zx'}
for kind in ('', '-arm64-v8a', '-armeabi-v7a', '-fdroid', '-gplay'):
    names |= {f'werk-android{kind}.apk', f'werk-{version}{kind}.apk'}


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def main():
    folder = Path(sys.argv[1])
    found = {path.name for path in folder.iterdir()}
    if found != names:
        raise SystemExit(f'missing: {sorted(names - found)}, not expected: {sorted(found - names)}')
    notes = release_notes((ROOT / 'CHANGELOG.md').read_text(), version)
    hashes = {name: digest(folder / name) for name in sorted(names)}
    (folder / 'appcast.json').write_text(json.dumps({
        'version': version,
        'date': datetime.date.today().isoformat(),
        'notes': ' '.join(notes.split())[:400],
        'notes_url': f'{PAGE}tag/v{version}',
        'channels': {channel: {'url': f'{PAGE}download/v{version}/{name}', 'sha256': hashes[name],
                               'size': (folder / name).stat().st_size} for channel, name in channels.items()},
    }, indent=2) + '\n')
    hashes['appcast.json'] = digest(folder / 'appcast.json')
    lines = [f'{hashes[name]}  {name}\n' for name in sorted(hashes)]
    (folder / 'SHA256SUMS').write_text(''.join(lines))
    print(f'{len(lines) + 1} files of {version}')


if __name__ == '__main__':
    main()
