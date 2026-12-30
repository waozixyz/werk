"""Require one verified APK signer matching the original public Pass release."""
import hashlib
from pathlib import Path
import re
import subprocess
import sys


SIGNER = '1ac82db5bc8f742b8161fdd7083cefc16b39524dce7d103a7eb7f1ee19589c2d'


def certificate_digest(report):
    # Build Tools 37 labels the signature scheme instead of numbering signers.
    rows = [line for line in report.splitlines() if 'certificate SHA-256 digest:' in line]
    if len(rows) != 1:
        raise SystemExit(f'Expected one APK signer certificate, found {len(rows)}')
    match = re.fullmatch(r'(?:Signer #1|V[123](?:\.\d+)? Signer:) certificate SHA-256 digest: ([0-9a-fA-F]{64})', rows[0])
    if not match:
        raise SystemExit('Unrecognized apksigner certificate format')
    return match[1].lower()


def verify_apk(path):
    report = subprocess.check_output(['apksigner', 'verify', '--print-certs', path], text=True)
    if certificate_digest(report) != SIGNER:
        raise SystemExit(f'{path.name} rejected (expected the original release signer)')


if __name__ == '__main__':
    option, filename = sys.argv[1:]
    path = Path(filename)
    if option == '--certificate':
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != SIGNER:
            raise SystemExit(f'Configured certificate SHA-256 {digest} differs from public Pass SHA-256 {SIGNER}. No APK signed.')
    elif option == '--apk':
        verify_apk(path)
    else:
        raise SystemExit('Expected --certificate or --apk')
