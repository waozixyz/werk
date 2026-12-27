"""Pair isolated Linux or USB Moto profiles using a disposable loopback Mesh node."""
from contextlib import contextmanager, closing
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import secrets
import select
import subprocess
import sys

import pexpect
import qrcode

root = Path(__file__).resolve().parents[1]
home = Path.home()
if not os.environ.get('ZX_NAMESPACE_ROOT') or os.environ.get('HARMONY_DESKTOP_RECOVERY') != '0':
    raise SystemExit('Use tests/mesh-pair.sh')
os.chdir(home)
werk = str(root / 'build/werk')


@contextmanager
def node():
    env = {k: v for k, v in os.environ.items() if not k.startswith('MESH_')}
    env.update(MESH_ADMIN_TOKEN=secrets.token_hex(32), MESH_ADDR='127.0.0.1:0', MESH_DB=str(home / 'node.db'),
               MESH_TOKEN_SECRET_HEX=secrets.token_hex(32), MESH_LAN_DISCOVERY='0',
               MESH_NODE_SYNC_INTERVAL_SECONDS='0')
    with subprocess.Popen([root.parent / 'mesh-server/mesh'], env=env,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as server:
        try:
            assert select.select([server.stdout], [], [], 15)[0], 'No port from node'
            port = server.stdout.readline().strip()
            assert port.isdigit(), 'Could not start Mesh'
            # A new node ships only Entity and Inbe. Register only the test scope.
            scope = 'private.werkzeug.v1.auth'
            app = dict(app_id='werkzeug', display_name='Werkzeug', app_schema_version=1,
                       collections=[dict(collection_prefix=scope, visibility='private', schema_version=1)],
                       capabilities=['sync', 'encrypted-records'],
                       features=[dict(id='sync', collections=[scope], requires_signed_tx=True)])
            with closing(HTTPConnection('127.0.0.1', int(port), timeout=5)) as connection:
                connection.request('POST', '/api/v1/apps', json.dumps(app),
                                   {'X-Mesh-Admin': env['MESH_ADMIN_TOKEN'], 'Content-Type': 'application/json'})
                response = connection.getresponse()
                assert response.status == 200 and json.loads(response.read())['app_id'] == 'werkzeug'
            yield 'http://127.0.0.1:' + port.decode()
        finally:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()


def run(device, *args, text='', code=0, binary=werk):
    reply = subprocess.run([binary, *args], env=device, input=text, capture_output=True,
                           text=True, timeout=35)
    if reply.returncode != code:
        raise RuntimeError(f'{args[:2]} returned {reply.returncode} {reply.stderr[:140]}')
    return reply.stdout.strip()


def pair(sender, receiver):
    with pexpect.spawn(werk, ['sync', 'show'], env=sender, encoding='utf-8', timeout=25, echo=False) as show:
        show.expect(r'(inbe-link:2:[^\r\n]+)')
        link = show.match.group(1)
        qrcode.make(link).save('link.png')
        subprocess.run([root / 'build/test-link-qr'], check=True, timeout=10)
        decoded = Path('decoded.txt').read_text()
        Path('decoded.txt').unlink()
        Path('link.png').unlink()
        assert decoded == link, 'Pairing QR mismatch'
        with pexpect.spawn(werk, ['sync', 'join'], env=receiver, encoding='utf-8', timeout=25, echo=False) as join:
            join.expect_exact('Enter the link code')
            join.sendline(decoded)
            comparison = r'Compare these digits on both devices: (\d{6})'
            join.expect(comparison)
            show.expect(comparison)
            assert show.match.group(1) == join.match.group(1)
            for process in (show, join):
                process.expect_exact('type yes')
                process.sendline('yes')
                process.expect(pexpect.EOF)
                process.close()
                assert process.exitstatus == 0, 'Pairing failed'


def verify(a, b, previous=None):
    if previous:
        run(a, 'sync', 'create', binary=previous)
        run(a, 'auth', 'import', binary=previous,
            text='otpauth://totp/Upgrade:carol?secret=GEZDGNBVGY3TQOJQ&issuer=Upgrade&sites=example.com\n')
        [original] = json.loads(run(a, 'auth', 'list', binary=previous))
        assert original['account'] == 'carol' and original['sites'] == ['example.com']
        keys = Path(a['WERK_DATA']) / 'account/keys.txt'
        before = keys.read_bytes()
        run(a, 'sync', 'now')
        assert json.loads(run(a, 'auth', 'list')) == [original]
        assert keys.read_bytes() == before
    else:
        run(a, 'sync', 'create')
    pair(a, b)
    print('Matched QR and comparison digits, both devices approved', flush=True)
    if previous:
        assert json.loads(run(b, 'auth', 'list')) == [original]
        run(b, 'auth', 'remove', original['id'])
        run(b, 'sync', 'now')
        assert json.loads(run(a, 'auth', 'list', binary=previous)) == []
        run(a, 'sync', 'now')
        assert json.loads(run(a, 'auth', 'list')) == []
        assert keys.read_bytes() == before
        print('Published client and upgraded peer exchanged a record and deletion', flush=True)
    for sender, receiver, name in [(a, b, 'alice'), (b, a, 'bob')]:
        assert run(sender, 'sync', 'pause') == 'Sync: paused'
        if name == 'alice':
            run(sender, 'auth', 'import', text='otpauth://totp/Test:alice?secret=JBSWY3DPEHPK3PXP&issuer=Test\n')
        else:
            run(sender, 'auth', 'rename', record, 'Test', name)
        [item] = json.loads(run(sender, 'auth', 'list'))
        record = item['id']
        assert item['account'] == name
        run(sender, 'sync', 'now', code=1)
        run(receiver, 'sync', 'now')
        pending = json.loads(run(receiver, 'auth', 'list'))
        assert [v['account'] for v in pending] == ([] if name == 'alice' else ['alice'])
        assert run(sender, 'sync', 'resume') == 'Sync: on'
        run(sender, 'sync', 'now')
        run(receiver, 'sync', 'now')
        assert json.loads(run(receiver, 'auth', 'list')) == [item]
    run(a, 'auth', 'remove', record)
    for device in (a, b):
        run(device, 'sync', 'now')
        assert json.loads(run(device, 'auth', 'list')) == []
    print('Both directions passed pause, queued edits, resume and deletion')


with node() as origin:
    clients = [dict(os.environ, WERK_DATA=str(home / name), WERK_SYNC_SERVER=origin)
               for name in ('sender', 'receiver')]
    try:
        if sys.argv[1:] == ['--moto']:
            import mesh_moto
            mesh_moto.verify(root, werk, run, clients[0])
        else:
            verify(*clients, *sys.argv[1:])
    except pexpect.ExceptionPexpect:
        raise RuntimeError('Pairing prompt or completion missing') from None
