"""Run python3 tests/window-class.py against the existing build/werk on private Xvfb."""
from configparser import ConfigParser
from contextlib import contextmanager
import os
from pathlib import Path
import select
import shlex
import subprocess
import tempfile
import time

from Xlib import X, display, error
from Xlib.protocol.event import ClientMessage


ROOT = Path(__file__).resolve().parents[1]
DESKTOP = ROOT / 'packaging/linux'


def entry(path):
    config = ConfigParser(interpolation=None)
    config.read(path, encoding='utf-8')
    return config['Desktop Entry']


def launches():
    main = entry(DESKTOP / 'xyz.waozi.werk.desktop')
    yield [], main['StartupWMClass'], main['Name']
    for path in sorted(DESKTOP.glob('xyz.waozi.werk.*.desktop')):
        tool = entry(path)
        command = shlex.split(tool['Exec'])
        if len(command) != 3 or command[:2] != ['werk', '--app']:
            raise ValueError(f'Unexpected tool command in {path}')
        yield command[1:], tool['StartupWMClass'], tool['Name']
    yield ['--mini'], main['StartupWMClass'], main['Name']


@contextmanager
def running(command, env, **options):
    process = subprocess.Popen(command, cwd=ROOT, env=env, **options)
    try:
        yield process
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def mapped_window(connection, process):
    root = connection.screen().root
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f'exited before mapping a window ({process.returncode})')
        for window in root.query_tree().children:
            try:
                attrs = window.get_attributes()
                if attrs.map_state == X.IsViewable and not attrs.override_redirect:
                    return window
            except error.BadWindow:
                continue
        time.sleep(0.05)
    raise RuntimeError('no mapped application window')


def close_window(connection, window, process):
    delete = connection.intern_atom('WM_DELETE_WINDOW')
    if delete not in (window.get_wm_protocols() or []):
        raise RuntimeError('WM_DELETE_WINDOW not advertised')
    window.send_event(ClientMessage(
        window=window, client_type=connection.intern_atom('WM_PROTOCOLS'),
        data=(32, [delete, X.CurrentTime, 0, 0, 0])))
    connection.flush()
    return process.wait(timeout=10)


def check(connection, env, args, expected, expected_title):
    with running([ROOT / 'build/werk', *args], env) as process:
        window = mapped_window(connection, process)
        actual = window.get_wm_class()
        title = window.get_wm_name()
        status = close_window(connection, window, process)
        print(f'{shlex.join(["werk", *args])}: title={title!r}, WM_CLASS={actual!r}, expected {expected!r}, '
              f'WM_DELETE_WINDOW exit {status}', flush=True)
        return title == expected_title and actual == (expected, expected) and status == 0


def main():
    for name in ('DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS'):
        os.environ.pop(name, None)
    os.environ['HARMONY_DESKTOP_RECOVERY'] = '0'
    server = ['Xvfb', '-displayfd', '1', '-screen', '0', '1024x900x24', '-nolisten', 'tcp']
    failed = 0
    with running(server, os.environ, stdout=subprocess.PIPE) as xvfb:
        if not select.select([xvfb.stdout], [], [], 10)[0]:
            raise RuntimeError('Xvfb startup timed out')
        number = xvfb.stdout.readline().strip()
        if not number.isdigit():
            raise RuntimeError('Xvfb did not allocate a private display')
        name = ':' + number.decode('ascii')
        connection = display.Display(name)
        try:
            for args, expected, expected_title in launches():
                with tempfile.TemporaryDirectory(prefix='werk-window-') as home:
                    env = dict(os.environ, DISPLAY=name, HOME=home, WERK_DATA=home + '/werk',
                               XDG_CONFIG_HOME=home + '/config', XDG_CACHE_HOME=home + '/cache',
                               XDG_DATA_HOME=home + '/data', XDG_RUNTIME_DIR=home,
                               XDG_STATE_HOME=home + '/state')
                    try:
                        if not check(connection, env, args, expected, expected_title):
                            failed += 1
                    except (RuntimeError, subprocess.TimeoutExpired, error.BadWindow) as exc:
                        print(f'{shlex.join(["werk", *args])}: {exc}', flush=True)
                        failed += 1
        finally:
            connection.close()
    if failed:
        raise SystemExit(f'{failed} window checks failed')


if __name__ == '__main__':
    main()
