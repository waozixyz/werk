"""Take the app out of the website's archive, with links that work in any folder: html5.py SITE.zip APP.zip"""
import json
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, Path as ZipPath, ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'packaging/web'))
from offline import worker

with ZipFile(sys.argv[1]) as site, ZipFile(sys.argv[2], 'w', ZIP_DEFLATED) as app:
    for name in site.namelist():
        if name.endswith('/') or name == 'app/offline.js':
            continue
        data = site.read(name)
        if name == 'app/index.html':
            page = data.decode()
            for path in ('icons/', 'manifest.webmanifest'):
                page = page.replace(f'"/{path}', f'"{path}')
            app.writestr('index.html', page)
        elif name.startswith('app/'):
            app.writestr(name[4:], data)
        elif name.startswith('icons/') or name == 'LICENSE.txt':
            app.writestr(name, data)
        elif name == 'manifest.webmanifest':
            manifest = json.loads(data)
            manifest.update(start_url='.', scope='.')
            for icon in manifest.get('icons', []):
                icon['src'] = icon['src'].lstrip('/')
            app.writestr(name, json.dumps(manifest, indent=2) + '\n')
    root = ZipPath(app)
    app.writestr('offline.js', worker(root, root))
