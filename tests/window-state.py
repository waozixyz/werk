"""Run through window-state.sh, which isolates the display and credentials."""
import json
import os
from pathlib import Path
import runpy
import subprocess
import sys
import time

from Xlib import X, display


windows = runpy.run_path(str(Path(__file__).with_name('window-class.py')))
werk = windows['ROOT'] / 'build/werk'


def edit(connection, window, case, data):
    def drive(*args):
        subprocess.run(['xdotool', *map(str, args)], check=True, timeout=8)

    def click(x, y):
        drive('mousemove', '--window', window.id, x, y, 'click', '--delay', 1, 1)

    window.set_input_focus(X.RevertToParent, X.CurrentTime)
    connection.sync()
    time.sleep(1.2)
    if case == 'home':
        for point in [(778, 28), (711, 133), (425, 194)]:  # Edit, Clock, Pinned
            click(*point)
            time.sleep(.25)
        click(812, 25)
    elif case == 'auth':
        click(225, 138)
        time.sleep(.3)
        for y, text in [(362, 'Example'), (443, 'Test'), (527, 'JBSWY3DPEHPK3PXP')]:
            click(270, y)
            drive('type', text)
        click(285, 582)
    elif case == 'calendar':
        click(430, 90)  # Week
    elif case == 'clock':
        click(535, 678)  # Stopwatch
    elif case == 'pass':
        click(590, 680)  # Settings
        time.sleep(.3)
        click(410, 490)  # Increase length
        drive('click', '--repeat', 4, 5)
        time.sleep(.3)
        click(425, 510)  # Save settings
    elif case == 'gallery':
        click(425, 470)
        deadline = time.monotonic() + 8
        while time.monotonic() < deadline:
            for dialog in connection.screen().root.query_tree().children:
                if (dialog.get_attributes().map_state == X.IsViewable and
                        dialog.get_wm_name() == 'Choose a local photo folder'):
                    dialog.set_input_focus(X.RevertToParent, X.CurrentTime)
                    connection.sync()
                    drive('key', 'alt+Home')
                    time.sleep(.8)
                    drive('key', 'Return')
                    time.sleep(.6)
                    return
            time.sleep(.1)
        raise RuntimeError('Gallery chooser did not open')
    else:
        settings = data / 'apps/calculator/calculator.txt'
        if case in ('failure', 'retry'):
            # Fail the replacement after the guest has read its initial state.
            settings.mkdir(parents=True)
        click(540, 90)  # Scientific
        if case in ('failure', 'retry'):
            time.sleep(.5)  # Allow the guest to consume the failed ticket.
        if case == 'retry':
            settings.rmdir()
            click(320, 90)  # Basic
    # Send WM_DELETE_WINDOW without polling the filesystem for a successful save.
    time.sleep(.08)


def verify(case, data, env):
    if case == 'home':
        return json.loads((data / 'profile/home.json').read_text())['order'][0] == {
            'id': 'clock', 'mode': 1}
    if case == 'auth':
        rows = subprocess.check_output([werk, 'auth', 'list'], env=env, timeout=15)
        return [(row['issuer'], row['account']) for row in json.loads(rows)] == [('Example', 'Test')]
    if case == 'gallery':
        return (data / 'gallery/location.txt').read_text() == str(Path.home().resolve())
    apps = data / 'apps'
    if case == 'calendar':
        return json.loads((apps / 'calendar/calendar.json').read_text())['default_view'] == 1
    if case == 'clock':
        return json.loads((apps / 'clock/clock.json').read_text())['lastTab'] == 2
    if case == 'pass':
        return (apps / 'pass/.kryon_pass_length.txt').read_text() == '17'
    settings = apps / 'calculator/calculator.txt'
    if case == 'failure':
        return settings.is_dir()
    return settings.read_text() == ('0 1' if case == 'retry' else '1 1')


def legacy_exits(connection, binary):
    # These are the five tool launchers shipped in the 0.4.7 amd64 deb.
    for args in [[], ['--mini']] + [['--app', name] for name in
                                     ('auth', 'calculator', 'clock', 'pass', 'workbook')]:
        env = dict(os.environ, WERK_DATA=str(Path.home() / 'legacy'))
        with windows['running']([binary, *args], env) as process:
            window = windows['mapped_window'](connection, process)
            time.sleep(.8)
            status = windows['close_window'](connection, window, process)
            print(f'legacy {args} WM close exit {status}', flush=True)
            if status != 0:
                raise RuntimeError(f'legacy {args} failed to close')


def main():
    if os.environ.get('WERK_PRIVATE_TEST') != '1':
        raise SystemExit('Run sh tests/window-state.sh')
    connection = display.Display()
    failed = []
    try:
        if sys.argv[1:2] == ['--legacy']:
            return legacy_exits(connection, Path(sys.argv[2]).resolve())
        for case in ('home', 'auth', 'calculator', 'calendar', 'clock',
                     'gallery', 'pass', 'failure', 'retry'):
            tool = 'calculator' if case in ('failure', 'retry') else case
            args = [] if tool == 'home' else ['--app', tool]
            data = Path.home() / ('data-' + case)
            env = dict(os.environ, WERK_DATA=str(data))
            try:
                with windows['running']([werk, *args], env) as process:
                    window = windows['mapped_window'](connection, process)
                    edit(connection, window, case, data)
                    status = windows['close_window'](connection, window, process)
                print(f'{case} WM close exit {status}', flush=True)
                if status != int(case == 'failure') or not verify(case, data, env):
                    failed.append(case)
            except (OSError, RuntimeError, subprocess.SubprocessError, ValueError) as exc:
                print(case, exc, flush=True)
                failed.append(case)
    finally:
        connection.close()
    if failed:
        raise SystemExit(f'Saved state checks failed for {failed}')


if __name__ == '__main__':
    main()
