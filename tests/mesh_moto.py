"""Pair one newly installed test package with the disposable Linux peer."""
import json
import struct
import subprocess
import time

import pexpect
import qrcode

package = 'xyz.waozi.werkzeug.mesh.test'
folder = 'files/ziran/libraries/werk-mesh-test/'


def adb(*args, data=b'', check=True):
    result = subprocess.run(['adb', '-s', 'ZE2223BQZT', *args], input=data,
                            capture_output=True, timeout=60, check=check)
    return result.stdout.strip() if not result.returncode else b''


def put(name, data):
    adb('shell', '-T', 'run-as', package, 'dd', 'of=' + folder + name, data=data)


def wait_for(name, pid):
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        value = adb('shell', 'run-as', package, 'cat', folder + name, check=False)
        if value:
            return value
        failure = adb('shell', 'run-as', package, 'cat', folder + 'failed', check=False)
        if failure:
            raise RuntimeError(f'Moto check failed at {failure[:120]!r}')
        if adb('shell', 'pidof', package, check=False) != pid:
            errors = adb('logcat', '-d', '--pid=' + pid.decode(), 'Ziran:E', '*:S', check=False)
            raise RuntimeError(f'Moto exited before {name}: {errors[-420:]!r}')
        time.sleep(0.2)
    raise RuntimeError(f'Missing Moto result for {name}')


def launch():
    adb('shell', 'am', 'start', '-n', package + '/com.ziran.app.ZxActivity')
    for _ in range(40):
        pid = adb('shell', 'pidof', package, check=False)
        if pid.isdigit():
            return pid
        time.sleep(0.1)
    raise RuntimeError('Test app did not start')


def verify(root, werk, run, sender):
    origin = sender['WERK_SYNC_SERVER']
    assert origin.startswith('http://127.0.0.1:')
    port = 'tcp:' + origin.rsplit(':', 1)[1]
    if adb('get-state') != b'device' or adb('shell', 'getprop', 'ro.serialno') != b'ZE2223BQZT':
        raise RuntimeError('Expected USB Moto')
    if adb('shell', 'pm', 'list', 'packages', package):
        raise RuntimeError('Test package already installed')
    executable = (root / 'build/werk').stat()
    run(sender, 'sync', 'create')
    run(sender, 'auth', 'import', text='otpauth://totp/Test:moto?secret=JBSWY3DPEHPK3PXP&issuer=Test\n')
    run(sender, 'sync', 'now')
    [record] = json.loads(run(sender, 'auth', 'list'))
    adb('reverse', '--no-rebind', port, port)
    try:
        if b'Success' not in adb('install', str(root / 'build/mesh-moto.apk')):
            raise RuntimeError('Test install failed')
        try:
            adb('shell', 'run-as', package, 'mkdir', '-p', folder)
            adb('shell', 'run-as', package, 'chmod', '700', 'files', 'files/ziran', 'files/ziran/libraries', folder)
            put('node', origin.encode())
            put('id', record['id'].encode())
            with pexpect.spawn(werk, ['sync', 'show'], env=sender, encoding='utf-8', timeout=35, echo=False) as show:
                show.expect(r'(inbe-link:2:[^\r\n]+)')
                image = qrcode.make(show.match.group(1), box_size=4).convert('L')
                put('frame', struct.pack('<II', *image.size) + image.tobytes())
                first = launch()
                digits = wait_for('digits', first)
                show.expect(r'Compare these digits on both devices: (\d{6})')
                if digits != show.match.group(1).encode():
                    raise RuntimeError('Comparison mismatch')
                show.expect_exact('type yes')
                show.sendline('yes')
                put('approve', digits)
                show.expect(pexpect.EOF)
                show.close()
                assert show.exitstatus == 0
            assert wait_for('paused', first) == b'ok'
            adb('shell', 'am', 'force-stop', package)
            run(sender, 'sync', 'now')
            assert json.loads(run(sender, 'auth', 'list')) == [record]
            second = launch()
            assert second != first and wait_for('resumed', second) == b'ok'
            run(sender, 'sync', 'now')
            assert json.loads(run(sender, 'auth', 'list')) == []
            current = (root / 'build/werk').stat()
            assert (executable.st_ino, executable.st_mtime_ns) == (current.st_ino, current.st_mtime_ns)
            print('Moto passed QR, approvals, sealed migration, paused deletion, restart and resume')
        finally:
            adb('uninstall', package)
            if adb('shell', 'pm', 'list', 'packages', package):
                raise RuntimeError('Test package still present')
            print('Temporary package removed')
    finally:
        adb('reverse', '--remove', port)
        assert not any(line.split()[1:2] == [port.encode()] for line in adb('reverse', '--list').splitlines())
        print('USB test mapping removed')
