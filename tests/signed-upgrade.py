"""Check the two release artifacts offline. Never query or change a device."""
import argparse
import hashlib
from pathlib import Path
import re
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'packaging/android'))
from apk_signer import verify_apk


PACKAGE = 'xyz.waozi.pass'


def check_baseline(path):
    with path.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    if digest != 'f86f22f6d8d011d8f5342d546265ccae301a004d2af78a9603af46ac2757a1cc':
        raise SystemExit('Expected the original universal public 0.4.7 APK checksum')


def inspect(path):
    verify_apk(path)
    manifest = subprocess.check_output(['aapt', 'dump', 'badging', path], text=True)
    fields = dict(re.findall(r"(\w+)='([^']*)'", manifest.splitlines()[0]))
    print(path.name, fields['name'], fields['versionName'], fields['versionCode'])
    errors = []
    if fields['name'] != PACKAGE:
        errors.append('wrong package ID')
    if 'application-debuggable' in manifest.splitlines():
        errors.append('debuggable build')
    if errors:
        raise SystemExit(f'{path.name} rejected ({", ".join(errors)})')
    return fields['versionName'], int(fields['versionCode'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('baseline', type=Path)
    parser.add_argument('successor', type=Path)
    parser.add_argument('--version')
    parser.add_argument('--code', type=int)
    args = parser.parse_args()
    check_baseline(args.baseline)
    if inspect(args.baseline.resolve()) != ('0.4.7', 21):
        parser.error('expected 0.4.7 (21) as the baseline')
    version, code = inspect(args.successor.resolve())
    if args.version is not None and version != args.version:
        parser.error('successor version differs from the release')
    if args.code is not None and code != args.code:
        parser.error('successor code differs from the release')
    if code <= 21:
        parser.error('successor version code must exceed 21')
    print('Package, signer and version checks passed. Device isolation and migration remain untested.')
