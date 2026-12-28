"""Run python3 tests/workbook-roundtrip.py against build/werk and the saved fixtures.

Needs Xvfb, python-xlib, xdotool and Gnumeric's ssconvert.
"""
import csv
import gzip
import io
import os
from pathlib import Path
import runpy
import select
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ET

from Xlib import X, display
from Xlib.protocol.event import ClientMessage


ROOT = Path(__file__).resolve().parents[1]
data_home = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local/share')
SAMPLES = Path(os.environ.get('WORKBOOK_SAMPLES') or data_home / 'harmony/plan-reference/reference/workbook-engine/samples')
windows = runpy.run_path(str(ROOT / 'tests/window-class.py'))
running = windows['running']
mapped_window = windows['mapped_window']


def keys(env, *names):
    subprocess.run(['xdotool', 'key', '--delay', '75', *names], env=env,
                   check=True, timeout=5)


def position(cell):
    return int(cell[1:]) - 1, ord(cell[0]) - ord('A')


def launch(connection, env, address, value):
    with running([ROOT / 'build/werk', '--app', 'workbook'], env) as app:
        window = mapped_window(connection, app)
        window.set_input_focus(X.RevertToParent, X.CurrentTime)
        connection.sync()
        # Mapping precedes the embedded guest's first frame.
        time.sleep(1)
        # Move past the host's Home button into the guest before navigating.
        keys(env, 'Tab', 'Tab', 'ctrl+Home')
        row, column = position(address)
        if row or column:
            keys(env, *(['Right'] * column), *(['Down'] * row))
        subprocess.run(['xdotool', 'type', '--delay', '140', value], env=env,
                       check=True, timeout=5)
        keys(env, 'Return')
        close_window(connection, window, app)


def close_window(connection, window, app):
    delete = connection.intern_atom('WM_DELETE_WINDOW')
    if delete not in (window.get_wm_protocols() or []):
        raise AssertionError('WM_DELETE_WINDOW not advertised')
    window.send_event(ClientMessage(
        window=window, client_type=connection.intern_atom('WM_PROTOCOLS'),
        data=(32, [delete, X.CurrentTime, 0, 0, 0])))
    connection.flush()
    status = app.wait(timeout=10)
    if status != 0:
        raise AssertionError(f'Workbook close exited {status}')


def transfer(connection, env, path, formulas):
    def choose(title, selected):
        output = subprocess.check_output(['xdotool', 'search', '--sync', '--onlyvisible',
                                          '--name', '^' + title + '$'], env=env, timeout=6)
        dialog = connection.create_resource_object('window', int(output.splitlines()[0]))
        dialog.set_input_focus(X.RevertToParent, X.CurrentTime)
        connection.sync()
        time.sleep(0.4)
        if selected is None:
            keys(env, 'Escape')
        else:
            if title == 'Open document':
                keys(env, 'ctrl+l')
            keys(env, 'ctrl+a')
            subprocess.run(['xdotool', 'type', '--delay', '8', str(selected)],
                           env=env, check=True, timeout=6)
            time.sleep(0.4)
            keys(env, 'Return')
        deadline = time.monotonic() + 5
        while subprocess.run(['xdotool', 'search', '--onlyvisible', '--name', '^' + title + '$'],
                             env=env, stdout=subprocess.DEVNULL, timeout=5).returncode == 0:
            if time.monotonic() > deadline:
                raise RuntimeError(title + ' did not close')
            time.sleep(0.1)
        window.set_input_focus(X.RevertToParent, X.CurrentTime)
        connection.sync()
        time.sleep(0.5)

    exported = Path(env['HOME']) / 'Export test.gnumeric'
    original = path.read_bytes()
    with running([ROOT / 'build/werk', '--app', 'workbook'], env) as app:
        window = mapped_window(connection, app)
        window.set_input_focus(X.RevertToParent, X.CurrentTime)
        connection.sync()
        time.sleep(1)
        keys(env, 'Tab', 'Tab', 'ctrl+shift+s')
        choose('Save document', exported)
        check_formulas(exported, formulas)
        assert values(env, exported) == values(env, path)
        keys(env, 'ctrl+o')
        choose('Open document', None)
        second = path.with_name('2-workbook.gnumeric')
        assert not second.exists()
        keys(env, 'ctrl+o')
        choose('Open document', exported)
        check_formulas(second, formulas)
        assert values(env, second) == values(env, path)
        close_window(connection, window, app)
    assert path.read_bytes() == original
    print('Save As, cancelled Open and second document passed', flush=True)


def values(env, path):
    # Read the persisted workbook independently of the guest's edit buffer.
    text = subprocess.check_output(['ssconvert', '-T', 'Gnumeric_stf:stf_csv', path, 'fd://1'],
                                   env=env, text=True, timeout=10)
    return list(csv.reader(io.StringIO(text)))


def check_formulas(path, formulas):
    data = path.read_bytes()
    if data.startswith(b'\x1f\x8b'):
        data = gzip.decompress(data)
    cells = {(int(c.get('Row')), int(c.get('Col'))): c
             for c in ET.fromstring(data).iter('{http://www.gnumeric.org/v10.dtd}Cell')}
    for address, formula in formulas.items():
        cell = cells[position(address)]
        # D3 and D4 may reuse the expression stored at D2.
        if address in ('D3', 'D4') and not cell.text:
            shared = cells[position('D2')].get('ExprID')
            if shared and cell.get('ExprID') == shared:
                continue
        if cell.text != formula or cell.get('ValueType') == '60':
            raise AssertionError(f'{address}: expected formula {formula}, got {cell.text!r}')


def check(connection, name, filename, formulas, edits):
    source = SAMPLES / filename
    original = source.read_bytes()
    with tempfile.TemporaryDirectory(prefix='werk-roundtrip-') as home:
        env = dict(os.environ, DISPLAY=name, HOME=home, WERK_DATA=home + '/werk',
                   ENTITY_DATA=home + '/entity', XDG_CONFIG_HOME=home + '/config',
                   XDG_CACHE_HOME=home + '/cache', XDG_DATA_HOME=home + '/data',
                   XDG_RUNTIME_DIR=home, XDG_STATE_HOME=home + '/state', LC_ALL='C.UTF-8')
        path = Path(env['WERK_DATA']) / 'apps/workbook/documents/workbook.gnumeric'
        path.parent.mkdir(parents=True)
        path.write_bytes(original)
        path.chmod(0o600)
        expected = values(env, path)
        check_formulas(path, formulas)
        # A second independent edit proves the guest loaded the first save.
        for address, replacement, results in edits:
            launch(connection, env, address, replacement)
            for cell, value in {address: replacement, **results}.items():
                row, column = position(cell)
                if row == len(expected):
                    expected.append([''] * len(expected[0]))
                expected[row][column] = value
            check_formulas(path, formulas)
            actual = values(env, path)
            if actual != expected:
                raise AssertionError(f'{filename}: expected {expected!r}, got {actual!r}')
            print(f'{filename}: {address}={replacement}, {results}, formulas intact, WM close exit 0', flush=True)
        if filename.startswith('werkzeug'):
            transfer(connection, env, path, formulas)
        if source.read_bytes() != original:
            raise AssertionError(f'{filename}: modified source')


def main():
    os.umask(0o077)  # Private storage requires 0700 for every directory in the scope.
    for key in ('DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS'):
        os.environ.pop(key, None)
    os.environ['HARMONY_DESKTOP_RECOVERY'] = '0'
    server = ['Xvfb', '-displayfd', '1', '-screen', '0', '1024x900x24', '-nolisten', 'tcp']
    with running(server, os.environ, stdout=subprocess.PIPE) as xvfb:
        if not select.select([xvfb.stdout], [], [], 10)[0]:
            raise RuntimeError('Xvfb startup timed out')
        number = xvfb.stdout.readline().strip()
        if not number.isdigit():
            raise RuntimeError('Xvfb did not allocate a private display')
        name = ':' + number.decode('ascii')
        connection = display.Display(name)
        try:
            check(connection, name, 'werkzeug-0.4.7-workbook.gnumeric', {'A2': '=A1*2'},
                  [('A1', '321', {'A2': '642'}), ('A4', '456', {'A2': '642'})])
            check(connection, name, 'linux-workbook.gnumeric',
                  {'D2': '=B2*C2', 'D3': '=B3*C3', 'D4': '=B4*C4', 'D5': '=sum(D2:D4)'},
                  [('C3', '5', {'D3': '6', 'D5': '21.45'}),
                   ('C2', '4', {'D2': '10', 'D5': '23.95'})])
        finally:
            connection.close()


if __name__ == '__main__':
    main()
