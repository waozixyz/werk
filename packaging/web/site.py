"""Assemble the Pages site from a fresh Ziran web build and its tool catalog."""

import hashlib
import html
from pathlib import Path
import shutil
from string import Template
import subprocess
import sys
import tempfile

from PIL import Image

from offline import worker


SOURCE = Path('site')
BUILD = Path(sys.argv[1])
ZIRAN = sys.argv[2]
ICON = Path('packaging/android/res/drawable-nodpi/werkzeug_icon.png')
DESCRIPTIONS = {
    'calculator': 'Work out a tip or a formula.',
    'clock': 'Time a task or set an alarm.',
    'calendar': 'Look up a date.',
    'workbook': 'Edit a spreadsheet.',
    'pass': 'Generate a password.',
    'auth': 'Get a two-factor code.',
}


def tool_links(output):
    catalog = subprocess.check_output([ZIRAN, 'run', 'packaging/web/catalog.ts'], text=True)
    names = dict(line.split('\t') for line in catalog.splitlines())
    # Local image folders and process access need native services. Require copy for new tools.
    if names.keys() - {'taskmgr', 'gallery'} != DESCRIPTIONS.keys():
        raise ValueError('Update the web tool descriptions to match the Werkzeug catalog')
    for key, description in DESCRIPTIONS.items():
        artwork, = Path('assets/tools').glob(key + '.*')
        image = f'images/{key}.webp'
        picture = Image.open(artwork)
        picture.thumbnail((320, 320), Image.Resampling.LANCZOS)
        picture.save(output / image, quality=84)
        yield (f'        <li><a href="/app/?arg=--app={key}">'
               f'<img src="/{image}" width="160" height="160" loading="lazy" alt="">'
               f'{html.escape(names[key])}<span>{html.escape(description)}</span></a></li>')


def package_app(output):
    # Keep relative imports, worker URLs and Ziran's integrity hashes intact.
    files = sorted(BUILD.glob('werkzeug-web*'))
    digest = hashlib.sha256()
    for path in files:
        if path.stat().st_size > 25 * 1024 * 1024:
            raise ValueError(f'{path} exceeds the Pages asset limit')
        digest.update(path.name.encode())
        with path.open('rb') as stream:
            digest.update(hashlib.file_digest(stream, 'sha256').digest())
    prefix = 'runtime/' + digest.hexdigest()[:16] + '/'
    directory = output / 'app' / prefix
    directory.mkdir(parents=True)
    for path in files:
        if path.suffix != '.html':
            shutil.copyfile(path, directory / path.name)
    page = (BUILD / 'werkzeug-web.html').read_text()
    if '<title>Ziran</title>' not in page or 'src="./werkzeug-web.js"' not in page:
        raise ValueError('Unexpected Ziran web shell')
    page = page.replace('href="./', f'href="{prefix}').replace('src="./', f'src="{prefix}')
    page = page.replace('<title>Ziran</title>', '''<title>Werkzeug</title>
<link rel="icon" href="/icons/icon-192.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="robots" content="noindex">
<link rel="canonical" href="https://werk.waozi.xyz/">''')
    page = page.replace('<body>', '''<body>
<style>
  #startup {position:fixed; inset:0; display:grid; place-content:center; text-align:center;
    gap:1rem; background:radial-gradient(ellipse at top,#ffe5bf,#fff9ef 70%); color:#462666; font:700 1.4rem system-ui}
  #startup img {margin:auto; border-radius:20px}
  body:has(.werk-workspace) #startup {display:none}
</style>
<div id="startup" role="status"><img src="/icons/icon-192.png" width="80" height="80" alt="">
<span>Werkzeug</span><noscript>Enable JavaScript to run Werkzeug.</noscript></div>
<script>
  // Give the first workspace render priority over offline installation.
  const mounted = new MutationObserver(() => {
    if (!document.querySelector('.werk-workspace')) return;
    mounted.disconnect();
    window.removeEventListener('error', startupError, true);
    window.removeEventListener('unhandledrejection', startupError);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./offline.js').catch(error => console.error(error));
    }
  });
  mounted.observe(document.documentElement, { childList: true, subtree: true });
  function startupError(event) {
    // Only a failed runtime script or a startup exception belongs here.
    // The renderer removes the splash when it takes over the page.
    if (event.target !== window && !(event.target instanceof HTMLScriptElement)) return;
    const message = document.querySelector('#startup span');
    if (message) message.textContent = 'Werkzeug could not load. Reload to try again.';
  }
  window.addEventListener('error', startupError, true);
  window.addEventListener('unhandledrejection', startupError);
</script>''')
    (output / 'app/index.html').write_text(page)
    (output / 'app/offline.js').write_text(worker(output, output / 'app'))


with tempfile.TemporaryDirectory() as temp:
    output = Path(temp) / 'pages'
    shutil.copytree(SOURCE, output)
    (output / 'icons').mkdir()
    for size in (192, 512):
        Image.open(ICON).resize((size, size), Image.Resampling.LANCZOS).save(
            output / f'icons/icon-{size}.png')
    style = hashlib.sha256((SOURCE / 'home.css').read_bytes()).hexdigest()[:12]
    page = Template((SOURCE / 'index.html').read_text())
    (output / 'index.html').write_text(page.substitute(style=style, tools='\n'.join(tool_links(output))))
    package_app(output)
    shutil.copyfile('LICENSE', output / 'LICENSE.txt')
    print(shutil.make_archive(str(BUILD / 'werkzeug-site'), 'zip', output))
