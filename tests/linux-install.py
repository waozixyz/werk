"""Private display checks run by linux-install.sh inside the extraction directory."""
import os
from pathlib import Path
import select
import signal
import sys
import time

from gi.repository import Gio, GLib
from PIL import Image
from Xlib import X, display
from Xlib.protocol.event import ClientMessage


prefix = Path(os.environ['prefix'])
share = prefix / 'share'
connection = display.Display()
root = connection.screen().root


def check(pid, binary, expected, title=None):
    """Require the packaged executable to paint and close its own window."""
    try:
        deadline = time.monotonic() + 15
        while time.monotonic() < deadline:
            if os.waitpid(pid, os.WNOHANG)[0]:
                pid = None
                raise RuntimeError(f'{expected} exited before drawing')
            for window in root.query_tree().children:
                if window.get_attributes().map_state != X.IsViewable:
                    continue
                if window.get_wm_class() != (expected, expected):
                    continue
                if title is not None and window.get_wm_name() != title:
                    raise RuntimeError(f'wrong bundle title {window.get_wm_name()!r}')
                size = window.get_geometry()
                image = window.get_image(0, 0, size.width, size.height, X.ZPixmap, 0xffffffff)
                frame = Image.frombytes('RGB', (size.width, size.height), image.data, 'raw', 'BGRX')
                if frame.getcolors(50) is not None:
                    continue
                if not Path(f'/proc/{pid}/exe').samefile(binary):
                    raise RuntimeError(f'wrong executable for {expected}')
                window.send_event(ClientMessage(
                    window=window, client_type=connection.intern_atom('WM_PROTOCOLS'),
                    data=(32, [connection.intern_atom('WM_DELETE_WINDOW'), X.CurrentTime, 0, 0, 0])))
                connection.flush()
                for _ in range(100):
                    child, status = os.waitpid(pid, os.WNOHANG)
                    if child:
                        pid = None
                        if status:
                            raise RuntimeError(f'{expected} exit status {status}')
                        print(binary, expected, 'painted and closed', flush=True)
                        return
                    time.sleep(.05)
                raise RuntimeError(f'{expected} did not close')
            time.sleep(.1)
        raise RuntimeError(f'{expected} did not draw')
    finally:
        if pid:
            os.kill(pid, signal.SIGKILL)
            os.waitpid(pid, 0)


def launch(entry, uris=(), stderr=-1):
    children = []
    entry.launch_uris_as_manager_with_fds(
        list(uris), None, GLib.SpawnFlags.SEARCH_PATH | GLib.SpawnFlags.DO_NOT_REAP_CHILD,
        None, None, lambda app, pid, data: children.append(pid), None, -1, -1, stderr)
    return children[0]


mime = 'application/x-ziran-bundle'
if Gio.content_type_guess('test file.zx', None)[0] != mime:
    raise RuntimeError('missing .zx association')
handler = Gio.AppInfo.get_default_for_type(mime, False)
if not handler or handler.get_id() != 'xyz.waozi.werk.desktop':
    raise RuntimeError('wrong .zx handler')
# The guest title distinguishes opening the quoted file from launching Home.
external = Path.cwd() / "external 'tool'.zx"
check(launch(handler, [external.as_uri()]), prefix / 'lib/werk/werk', 'werk',
      'External Workbook Test')

bundle = Path.cwd() / "not a valid 'bundle'.zx"
bundle.touch()
with open('bundle.log', 'w+b') as log:
    pid = launch(handler, [bundle.as_uri()], log.fileno())
    fd = os.pidfd_open(pid)
    try:
        if not select.select([fd], [], [], 10)[0]:
            os.kill(pid, signal.SIGKILL)
        status = os.waitpid(pid, 0)[1]
    finally:
        os.close(fd)
    log.seek(0)
    if os.waitstatus_to_exitcode(status) != 1 or b'incompatible app bundle' not in log.read():
        raise RuntimeError('launcher did not reject the invalid bundle')

for tool in ['', 'auth', 'calculator', 'calendar', 'clock', 'gallery', 'pass', 'taskmgr', 'workbook']:
    name = 'xyz.waozi.werk' + ('.' + tool if tool else '') + '.desktop'
    entry = Gio.DesktopAppInfo.new(name)
    expected = 'werk-' + tool if tool else 'werk'
    if not entry or entry.get_startup_wm_class() != expected or entry.get_string('Icon') != expected:
        raise RuntimeError(f'invalid launcher {name}')
    path = share / 'icons/hicolor/512x512/apps' / (expected + '.png')
    for item in [share / 'applications' / name, path]:
        if not item.stat().st_mode & 4:
            raise RuntimeError(f'unreadable {item}')
    with Image.open(path) as icon:
        if icon.size != (512, 512) or icon.format != 'PNG':
            raise RuntimeError(f'invalid icon {path}')
        icon.verify()
    check(launch(entry), prefix / 'lib/werk/werk', expected)

for folder, launcher, lib in [(Path('werk-linux-' + sys.argv[1]), 'werk', 'lib'),
                              (Path('squashfs-root'), 'AppRun', 'usr/lib')]:
    for tool in ['workbook', 'pass']:
        pid = os.posix_spawn(str(folder / launcher), [launcher, '--app', tool], os.environ)
        check(pid, folder / lib / 'werk/werk', 'werk-' + tool)
