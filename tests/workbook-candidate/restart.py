"""Run two real processes under a single tools/private-app private home."""
import os
import subprocess
import sys
import time

if os.environ.get('HARMONY_DESKTOP_RECOVERY') != '0' or not os.environ.get('ZX_NAMESPACE_ROOT'):
    raise SystemExit('Use tools/private-app')
os.environ.update(GIO_USE_VFS='local', GSETTINGS_BACKEND='memory')
os.environ['WERK_UPGRADE_PICKER'] = os.environ['HOME']
os.environ['WERK_UPGRADE_TEST_DATA'] = os.path.join(os.environ['HOME'], 'werk-upgrade-test')
command = ['build/upgrade']
if sys.argv[1:] == ['--zx']:
    os.environ['XDG_CACHE_HOME'] = os.path.abspath('build/test-cache')
    command = ['../../../../ziran/ziran', 'run', 'build/upgrade.zx']


def choose(title, filename=None):
    def key(*names):
        subprocess.run(['xdotool', 'key', '--delay', '65', *names], check=True, timeout=5)

    windows = subprocess.check_output(['xdotool', 'search', '--sync', '--onlyvisible',
                                       '--name', '^' + title + '$'], timeout=10)
    window = windows.splitlines()[0].decode()
    subprocess.run(['xdotool', 'windowfocus', '--sync', window], check=True, timeout=4)
    time.sleep(0.6)
    if filename:
        if title == 'Open document':
            key('ctrl+l')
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
    app = subprocess.Popen(['stdbuf', '-oL', *command],
                           stdout=subprocess.PIPE, text=True)
    try:
        if stage == 'saved':
            choose('Open document')
            choose('Open document', 'shop.gnumeric')
            choose('Save document')
            choose('Save document', 'exported.gnumeric')
        for _ in range(200):
            if app.poll() is not None:
                raise RuntimeError(f'Upgrade exited {app.returncode}: {app.stdout.read()[:500]}')
            if subprocess.run(['xdotool', 'search', '--onlyvisible', '--name', '^Workbook upgrade test$'],
                              stdout=subprocess.DEVNULL).returncode == 0:
                break
            time.sleep(0.1)
        else:
            raise RuntimeError('Upgrade window missing')
    finally:
        app.terminate()
        try:
            text, _ = app.communicate(timeout=5)
        except subprocess.TimeoutExpired:
            app.kill()
            text, _ = app.communicate()
    assert f'Upgrade {stage} 642 45.5' in text, text[:500]
    print(text.strip())
