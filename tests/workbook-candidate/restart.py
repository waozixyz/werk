"""Run two real processes under a single tools/private-app private home."""
import os
from pathlib import Path
import select
import subprocess
import sys
import time

if os.environ.get('HARMONY_DESKTOP_RECOVERY') != '0' or not os.environ.get('ZX_NAMESPACE_ROOT'):
    raise SystemExit('Use tools/private-app')
os.environ.update(GIO_USE_VFS='local', GIO_USE_VOLUME_MONITOR='unix',
                  GSETTINGS_BACKEND='memory', G_DEBUG='fatal-criticals')
os.environ['WERK_UPGRADE_PICKER'] = os.environ['HOME']
os.environ['WERK_UPGRADE_TEST_DATA'] = os.path.join(os.environ['HOME'], '.werk-upgrade-test')
command = ['build/upgrade']
if sys.argv[1:] == ['--zx']:
    os.environ['XDG_CACHE_HOME'] = os.path.abspath('build/test-cache')
    os.environ['ZIRAN_ROOT'] = os.path.abspath('../../../../ziran/ziran')
    command = ['../../../../ziran/ziran/build/ziran-compile', 'run', 'build/upgrade.zx']


def visible(app, title):
    # A cold ZX runner can rebuild its providers before creating the first window.
    deadline = time.monotonic() + (300 if '--zx' in sys.argv and title == 'Open document' else 90)
    while time.monotonic() < deadline:
        if app.poll() is not None:
            raise RuntimeError(f'Upgrade exited {app.returncode}: {app.stdout.read()[:500]}')
        result = subprocess.run(['xdotool', 'search', '--onlyvisible', '--name', '^' + title + '$'],
                                stdout=subprocess.PIPE, timeout=3, text=True)
        if result.returncode == 0:
            return result.stdout.splitlines()[0]
        time.sleep(0.2)
    raise RuntimeError(f'Missing window {title}')


def choose(app, title, filename=None):
    def key(*names):
        subprocess.run(['xdotool', 'key', '--delay', '65', *names], check=True, timeout=5)

    window = visible(app, title)
    subprocess.run(['xdotool', 'windowfocus', '--sync', window], check=True, timeout=4)
    time.sleep(0.6)
    if filename:
        if title == 'Open document':
            # Only the synthetic import is visible in the private home.
            assert [f for f in os.listdir(os.environ['HOME']) if not f.startswith('.')] == [filename]
            key('alt+Home')
            time.sleep(0.6)
            key('Home')
        else:
            key('ctrl+a')
            subprocess.run(['xdotool', 'type', '--delay', '10', os.path.join(os.environ['HOME'], filename)],
                           check=True, timeout=5)
        time.sleep(0.6)
        key('Return')
    else:
        key('Escape')
    for _ in range(60):
        if subprocess.run(['xdotool', 'getwindowname', window], stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL, timeout=2).returncode:
            return
        time.sleep(0.1)
    raise RuntimeError(f'{title} did not close')


for stage in ('saved', 'restarted'):
    observed = b''
    app = subprocess.Popen(['stdbuf', '-oL', *command],
                           stdout=subprocess.PIPE, text=True)
    try:
        if stage == 'saved':
            choose(app, 'Open document')
            choose(app, 'Open document', 'shop.gnumeric')
            choose(app, 'Save document')
            choose(app, 'Save document', 'exported.gnumeric')
        else:
            choose(app, 'Open document')
            choose(app, 'Save document')
        visible(app, 'Workbook upgrade test')
        if stage == 'restarted':
            # GTK closes before the next frame delivers the cancellation.
            deadline = time.monotonic() + 10
            while b'Both native dialogs cancelled with draft intact' not in observed:
                if not select.select([app.stdout], [], [], max(0, deadline - time.monotonic()))[0]:
                    raise RuntimeError(f'Missing cancellation result: {observed[:500]}')
                block = os.read(app.stdout.fileno(), 4096)
                if not block:
                    raise RuntimeError(f'Exited before cancellation result: {observed[:500]}')
                observed += block
    finally:
        app.terminate()
        try:
            text, _ = app.communicate(timeout=5)
        except subprocess.TimeoutExpired:
            app.kill()
            text, _ = app.communicate()
    text = observed.decode() + text
    assert f'Upgrade {stage} 642 45.5' in text, text[:500]
    documents = Path(os.environ['WERK_UPGRADE_TEST_DATA'])
    assert any(documents.rglob('3-document.gnumeric')), 'Missing private documents'
    leftovers = [f.name for f in documents.rglob('*') if f.name.startswith(('incoming', 'outgoing'))]
    assert not leftovers, leftovers
    print(text.strip())
