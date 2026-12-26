"""Bind the offline app to the exact files of the site or standalone ZIP."""
import base64
import hashlib
import json
from pathlib import Path


def worker(root, app):
    # Both pathlib.Path and zipfile.Path support streaming the runtime files.
    assets = {'.': app / 'index.html'}
    for version in (app / 'runtime').iterdir():
        for path in version.iterdir():
            assets[f'runtime/{version.name}/{path.name}'] = path
    for name in ('icons/icon-192.png', 'icons/icon-512.png', 'manifest.webmanifest'):
        assets[name if app == root else '/' + name] = root / name
    hashes = {}
    for url, path in assets.items():
        with path.open('rb') as stream:
            digest = hashlib.file_digest(stream, 'sha256').digest()
        hashes[url] = 'sha256-' + base64.b64encode(digest).decode('ascii')
    manifest = json.dumps(hashes, sort_keys=True)
    version = hashlib.sha256(manifest.encode()).hexdigest()[:24]
    script = Path(__file__).with_name('offline.js').read_text()
    return f'const version = "{version}";\nconst assets = {manifest};\n' + script
