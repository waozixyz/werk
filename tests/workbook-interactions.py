"""Linux Workbook pair checks. Run with python3 -B tests/workbook-interactions.py.

Requires the sibling Ziran editor benchmark prerequisites, xclip and permission
for GDB to attach to the disposable editor processes on this private X server.
"""
from contextlib import contextmanager, ExitStack
import csv
import io
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time

BENCH = Path(__file__).resolve().parents[3] / 'ziran/ziran/tests/benchmarks/applications/shared-module-memory'
sys.path.insert(0, str(BENCH))
import baseline_pilot as pilot
from editor_cycles import backing, guest_range, spreadsheet_provider
from editor_stress import close


def wait_for(test, label):
    deadline = time.monotonic() + 20
    while not test():
        if time.monotonic() > deadline:
            raise TimeoutError(label)
        time.sleep(.05)


@contextmanager
def paused(app, symbol, trigger):
    # Stop in the actual spreadsheet library. A sleep after Ctrl+S cannot
    # establish that another window acted before serialization finished.
    with tempfile.TemporaryDirectory() as tmp:
        ready, hit = Path(tmp)/'ready', Path(tmp)/'hit'
        command = ['gdb', '-nx', '-q', '-batch', '-p', str(app['proc'].pid),
                   '-ex', 'set debuginfod enabled off', '-ex', 'set print thread-events off',
                   '-ex', 'tbreak ' + symbol, '-ex', f'python open({str(ready)!r}, "w").close()',
                   '-ex', 'continue', '-ex', f'python assert gdb.newest_frame().name() == {symbol!r}; '
                   f'open({str(hit)!r}, "w").close()',
                   '-ex', 'python import sys; sys.stdin.readline()', '-ex', 'detach']
        with pilot.process(command, stdin=subprocess.PIPE, env=dict(app['env'], DEBUGINFOD_URLS='')) as debugger:
            def marker(path):
                if debugger.poll() is not None:
                    raise RuntimeError(f'GDB exited before {symbol} {path.name}')
                return path.exists()

            wait_for(lambda: marker(ready), symbol + ' attach')
            trigger()
            wait_for(lambda: marker(hit), symbol + ' breakpoint')
            try:
                yield
                if app['proc'].poll() is None:
                    marker(hit)
            finally:
                debugger.communicate(b'\n', timeout=10)
                if debugger.returncode and app['proc'].returncode != -signal.SIGKILL:
                    raise RuntimeError('GDB detach failed')


def interrupt(conn, app):
    # Hold the process before rename, even when the staging write is too
    # short for an inotify observer to interrupt reliably.
    path, proc = app['path'], app['proc']
    original = path.read_bytes()
    before = set(path.parent.iterdir())
    pilot.focus(conn, app['window'])
    with paused(app, 'rename',
                lambda: pilot.keys(app['env'], 'ctrl+Home', '8', '7', 'Return', 'ctrl+s')):
        staged, = set(path.parent.iterdir()) - before
        assert staged.name.startswith(('.gsf-save-', path.name + '.tmp-')), staged.name
        assert staged.is_file() and path.read_bytes() == original
        os.killpg(proc.pid, signal.SIGKILL)
    assert proc.wait(timeout=5) == -signal.SIGKILL
    assert staged.exists() and path.read_bytes() == original


def launch(stack, conn, env, kind, path, hashes, guest):
    if kind == 'A':
        pilot.native_environment(env)
        cmd = [pilot.ROOT/'build/ziran-compile', 'run', 'build/workbook.zx', '--', path]
    else:
        cmd = [pilot.HOST, '--app', 'workbook']
    previous = {w.id for w in conn.screen().root.query_tree().children}
    proc = stack.enter_context(pilot.process(cmd, env=env, cwd=pilot.A if kind == 'A' else pilot.B))
    app = dict(kind=kind, env=env, path=path, proc=proc, start=time.monotonic())
    pilot.opened(conn, app, previous)
    app['exe'] = pilot.digest(Path('/proc')/str(proc.pid)/'exe')
    if app['exe'] != hashes['ziran-ui' if kind == 'A' else 'werk']:
        raise RuntimeError('editor executable changed during launch')
    if kind == 'B' or 'ZIRAN_SHARE_IMAGE' in env:
        app['image'] = backing(app, hashes, guest)[:2]
    else:
        lines = Path(f'/proc/{proc.pid}/maps').read_text().splitlines()
        image, = [line.split() for line in lines if '/memfd:ziran-image (deleted)' in line]
        app['image'] = image[3], int(image[4])
    time.sleep(1)
    if kind == 'B':
        pilot.keys(env, 'Tab', 'Tab')
    return app


def saved(app, value, *keys):
    path = app['path']
    with path.open('rb') as old:
        pilot.keys(app['env'], *keys, 'ctrl+s')
        wait_for(lambda: not os.path.samestat(os.fstat(old.fileno()), path.stat()), f'save {value}')
    pilot.check(app['env'], path, value)


def clipboard(app):
    return subprocess.check_output(['xclip', '-selection', 'clipboard', '-out'],
                                   env=app['env'], timeout=5, text=True).rstrip('\r\n')


def check_rows(app, value, marker):
    text = subprocess.check_output(['ssconvert', '-T', 'Gnumeric_stf:stf_csv', app['path'], 'fd://1'],
                                   env=app['env'], timeout=10, text=True)
    rows = csv.reader(io.StringIO(text))
    actual = {(r, c): v for r, row in enumerate(rows) for c, v in enumerate(row) if v}
    assert actual == {(0, 0): str(value), (0, 1): str(value*2), (50, 0): str(marker)}, actual


def exercise(order, sharing):
    print('order', order, 'sharing', sharing, flush=True)
    hashes, guest = pilot.binaries('AB'), guest_range()
    provider = None
    with tempfile.TemporaryDirectory() as tmp, pilot.server() as (name, conn), ExitStack() as stack:
        def reopen(app):
            nonlocal provider
            current = launch(stack, conn, app['env'], app['kind'], app['path'], hashes, guest)
            if current['kind'] == 'A':
                mapped = spreadsheet_provider(current)
                if provider is not None and provider != mapped:
                    raise RuntimeError('spreadsheet provider changed between launches')
                provider = mapped
            return current

        def start(kind, seed):
            env = pilot.profile(Path(tmp)/str(seed), name)
            if sharing and kind == 'A':
                env['ZIRAN_SHARE_IMAGE'] = '1'
            return reopen(dict(kind=kind, env=env, path=pilot.fixture(env, kind, seed)))

        peer, live = (start(kind, seed) for kind, seed in zip(order, (17, 29)))
        standalone = peer if peer['kind'] == 'A' else live
        control = start('A', 97)
        assert (control['image'] == standalone['image']) == sharing
        env = live['env']
        pilot.focus(conn, peer['window'])
        with paused(peer, 'workbook_recalc',
                    lambda: pilot.keys(peer['env'], 'ctrl+Home', '3', '1', 'Return', 'ctrl+s')):
            pilot.focus(conn, live['window'])
            saved(live, 43, 'ctrl+Home', '4', '3', 'Return')
        wait_for(lambda: pilot.values(peer['env'], peer['path']) == ['31', '62'], 'peer recalculation')
        pilot.keys(env, 'ctrl+Home', 'ctrl+c')
        assert clipboard(live) == '43'
        pilot.focus(conn, peer['window'])
        with paused(peer, 'workbook_view_save_to_output',
                    lambda: pilot.keys(peer['env'], 'ctrl+Home', '5', '7', 'Return', 'ctrl+s')):
            pilot.focus(conn, live['window'])
            saved(live, 29, 'ctrl+z')
            saved(live, 43, 'ctrl+y')
            pilot.keys(env, 'ctrl+Home', *(['Down'] * 50))
            assert clipboard(live) == '43'
        wait_for(lambda: pilot.values(peer['env'], peer['path']) == ['57', '114'], 'peer save')
        assert conn.get_input_focus().focus.id == live['window'].id
        assert clipboard(live) == '43'
        saved(live, 43, 'ctrl+v')
        check_rows(live, 43, 43)
        # Recalculation can stop on the first digit. Observe its autosave
        # before typing the rest so it cannot be mistaken for the final save.
        with paused(live, 'workbook_recalc', lambda: pilot.keys(env, 'ctrl+Home', '6')):
            close(conn, peer)
        pilot.focus(conn, live['window'])
        wait_for(lambda: pilot.values(env, live['path']) == ['6', '12'], 'survivor autosave')
        saved(live, 61, '1', 'Return')
        close(conn, live)
        check_rows(live, 61, 43)
        live = reopen(live)
        saved(live, 73, 'ctrl+Home', '7', '3', 'Return')
        check_rows(live, 73, 43)
        peer = reopen(peer)
        pilot.check(peer['env'], peer['path'], 57)
        interrupt(conn, peer)
        pilot.focus(conn, live['window'])
        saved(live, 79, 'ctrl+Home', '7', '9', 'Return')
        peer = reopen(peer)
        saved(peer, 57)
        saved(peer, 83, 'ctrl+Home', '8', '3', 'Return')
        close(conn, peer)
        close(conn, live)
        check_rows(live, 79, 43)
        pilot.check(peer['env'], peer['path'], 83)
        if spreadsheet_provider(control) != provider or pilot.binaries('AB') != hashes:
            raise RuntimeError('inputs changed during interaction checks')
        close(conn, control)
        pilot.check(control['env'], control['path'], 97)
        print('interaction, recalculation close and interrupted save passed', flush=True)
        return dict(hashes=hashes, provider=provider)


if __name__ == '__main__':
    if not __debug__:
        raise RuntimeError('enable assertions')
    os.umask(0o077)
    for key in ('ZX_BENCH_STATIC_IMAGE', 'ZX_BENCH_BORROW_GUEST', 'ZIRAN_SHARE_IMAGE'):
        os.environ.pop(key, None)
    inputs = None
    for enabled in (False, True):
        for launch_order in ('AB', 'BA'):
            current = exercise(launch_order, enabled)
            if inputs is not None and inputs != current:
                raise RuntimeError('inputs changed between interaction cases')
            inputs = current
    print(json.dumps(inputs, sort_keys=True))
