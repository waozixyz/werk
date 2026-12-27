"""Run via repeat-upgrade.sh with a private session bus and keyring."""
import base64
import hmac
import json
import os
from pathlib import Path
import subprocess
import sys
import time

build = Path(__file__).resolve().parents[1] / 'build'
data = Path(os.environ['WERK_DATA'])
if data != Path.home() / 'werk-test' or Path.cwd() != Path.home() / 'legacy':
    raise RuntimeError('Run tests/repeat-upgrade.sh')


def run(binary, *args):
    return subprocess.check_output([build / binary, *args], text=True, timeout=30).strip()


def totp(window):
    digest = hmac.digest(secret, window.to_bytes(8, 'big'), 'sha1')
    offset = digest[-1] & 15
    value = int.from_bytes(digest[offset:offset + 4], 'big') & 0x7fffffff
    return f'{value % 1000000:06d}'


# v0.4.7 migration_test.sh and auth_command_test.py, plus a deleted row.
profiles = ('Example\texample.com\talice\t24\t1\t1\t1\t1\t1\t\n'
            'Second\texample.org\tbob\t16\t2\t1\t1\t1\t1\t\n')
Path('profiles.tsv').write_text(profiles)
Path('.kryon_pass_length.txt').write_text('24')
Path('.kryon_pass_theme_mode.txt').write_text('2')
Path('.kryon_pass_theme_id.txt').write_text('5')
secret = b'12345678901234567890'
encoded = base64.b32encode(secret).decode()
record = '0123456789abcdef0123456789abcdef'
link = f'otpauth://totp/Fixture:alice?secret={encoded}&issuer=Fixture'
table = f'{record}\t1700000000000\tV\t1\t{link}\nremoved\t1700000000001\tD\t0\t\n'
legacy = data / 'records/auth.txt'
distributed = len(sys.argv) == 3
status = 'Account: none on this device\nAuth accounts: 1'
if distributed:
    _, previous, previous_pass = sys.argv
    assert run(previous_pass, '--version') == 'pass 0.4.7'
    assert run(previous, 'sync', 'status') == 'Account: none on this device\nAuth accounts: 0'
    fixture = Path('fixture.txt')
    fixture.write_text(link + '\notpauth://totp/Deleted:bob?secret=JBSWY3DPEHPK3PXP&issuer=Deleted\n')
    assert run(previous, 'auth', 'import', str(fixture)) == 'Added 2 accounts'
    entries = {entry['issuer']: entry for entry in json.loads(run(previous, 'auth', 'list'))}
    record = entries['Fixture']['id']
    assert run(previous, 'auth', 'remove', entries['Deleted']['id']) == 'Removed'
    assert run(previous, 'auth', 'sites', record, 'example.org') == 'Saved'
    start = int(time.time()) // 30
    assert run(previous, 'auth', 'code', record).split()[0] in (totp(start), totp(int(time.time()) // 30))
    # This is a real legacy account. Its first transfer must fail on loopback.
    assert os.environ['WERK_SYNC_SERVER'] == 'https://127.0.0.1:1'
    created = subprocess.run([previous, 'sync', 'create'], capture_output=True, timeout=15)
    assert created.returncode == 1 and b'Created an account' in created.stdout
    status = run(previous, 'sync', 'status')
    assert status == 'Account: on https://127.0.0.1:1\nSync: on\nAuth accounts: 1'
    original = json.loads(subprocess.check_output([previous, 'auth', 'list'], stderr=subprocess.PIPE, timeout=15))
    keys = data / 'account/keys.txt'
    key_bytes = keys.read_bytes()
    table = legacy.read_text()
else:
    legacy.parent.mkdir(parents=True)
    legacy.write_text(table)
store = data / 'apps/pass'
sealed = data / 'tao-records/auth.txt'
for attempt in (1, 2):
    run('test-pass-migration')
    assert (store / '.tao-pass-migrated').read_text() == '1\n'
    assert (store / 'profiles.tsv').read_text() == profiles == Path('profiles.tsv').read_text()
    assert (store / 'profiles.tsv').stat().st_mode & 0o777 == 0o600
    assert (data / 'profile/settings.txt').read_text() == 'theme_mode=2\naccent=5\nmaterial=1\n'
    # Expected credentials from a8c0099 scripts/lesspass_compat_test.py.
    expected = [r"""vn55zh!&h-~'"O`UK|!$\@ow""", '50a$.3=TQbprO.pu']
    for line, password in zip((store / 'profiles.tsv').read_text().splitlines(), expected, strict=True):
        _, site, login, length, counter, *_ = line.split('\t')
        args = ('--length', length, '--counter', counter, site, login, 'password')
        if distributed:
            assert run(previous_pass, *args) == password
        assert run('pass', *args) == password
    listing = run('werk', 'auth', 'list')
    assert encoded not in listing
    [row] = json.loads(listing)
    assert row['id'] == record and row['issuer'] == 'Fixture'
    assert row['account'] == ('alice' if attempt == 1 else 'edited')
    start = int(time.time()) // 30
    code, seconds = run('werk', 'auth', 'code', record).split()
    assert code in (totp(start), totp(int(time.time()) // 30)) and 1 <= int(seconds) <= 30
    assert run('werk', 'sync', 'status') == status
    if distributed:
        if attempt == 1:
            assert [row] == original
            assert run('werk', 'sync', 'pause') == 'Sync: paused'
            assert run('werk', 'sync', 'status') == status.replace('Sync: on', 'Sync: paused')
            paused = subprocess.run([build / 'werk', 'sync', 'now'], capture_output=True, timeout=15)
            assert paused.returncode == 1 and b'Sync is paused' in paused.stderr
            assert run('werk', 'sync', 'resume') == 'Sync: on'
        assert row['sites'] == ['example.org'] and keys.read_bytes() == key_bytes
    assert legacy.read_text() == table and encoded not in sealed.read_text()
    if attempt == 1:
        assert run('werk', 'auth', 'rename', record, 'Fixture', 'edited') == 'Saved'
        snapshot = sealed.read_bytes()
        Path('.kryon_pass_length.txt').write_text('30')
    else:
        assert sealed.read_bytes() == snapshot
    print(f'Upgrade {attempt} passed with two Pass profiles and one live Auth account')
