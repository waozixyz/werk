"""Run two real processes under a single tools/private-app private home."""
import os
import subprocess
import sys
import time

if os.environ.get('HARMONY_DESKTOP_RECOVERY') != '0' or not os.environ.get('ZX_NAMESPACE_ROOT'):
    raise SystemExit('Use tools/private-app')
os.environ['WERK_UPGRADE_TEST_DATA'] = os.path.join(os.environ['HOME'], 'werk-upgrade-test')
command = ['build/upgrade']
if sys.argv[1:] == ['--zx']:
    os.environ['XDG_CACHE_HOME'] = os.path.abspath('build/test-cache')
    command = ['../../../../ziran/ziran', 'run', 'build/upgrade.zx']
for stage in ('saved', 'restarted'):
    app = subprocess.Popen(['stdbuf', '-oL', *command],
                           stdout=subprocess.PIPE, text=True)
    try:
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
