"""Check the two release artifacts offline. Never query or change a device."""
import argparse
import hashlib
from pathlib import Path
import re
import subprocess


PACKAGE = 'xyz.waozi.pass'
# Public certificate of the universal werk-0.4.7.apk from waozixyz/werk.
SIGNER = '1ac82db5bc8f742b8161fdd7083cefc16b39524dce7d103a7eb7f1ee19589c2d'


def check_baseline(path):
    with path.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    if digest != 'f86f22f6d8d011d8f5342d546265ccae301a004d2af78a9603af46ac2757a1cc':
        raise SystemExit('Expected the original universal public 0.4.7 APK checksum')


def inspect(path):
    signature = subprocess.check_output(
        ['apksigner', 'verify', '--print-certs', path], text=True)
    signers = re.findall(r'^Signer #\d+ certificate SHA-256 digest: (\w+)$',
                         signature, re.MULTILINE)
    manifest = subprocess.check_output(['aapt', 'dump', 'badging', path], text=True)
    fields = dict(re.findall(r"(\w+)='([^']*)'", manifest.splitlines()[0]))
    print(path.name, fields['name'], fields['versionName'], fields['versionCode'])
    errors = []
    if fields['name'] != PACKAGE:
        errors.append('wrong package ID')
    if signers != [SIGNER]:
        errors.append('expected the original release signer')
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
