"""Embed only the named synthetic migration fixtures, never a host data directory."""
from pathlib import Path

samples = Path.home() / 'plans/reference/workbook-engine/samples'
Path('build').mkdir(exist_ok=True)
with Path('build/fixtures.ts').open('w') as output:
    for name, source in [('old', 'werkzeug-0.4.7-workbook.gnumeric'),
                         ('shop', 'linux-workbook.gnumeric'),
                         ('android', 'android-workbook.json')]:
        data = (samples / source).read_bytes()
        if not 0 < len(data) <= 65536:
            raise ValueError(source)
        output.write(f'export const {name} = new Uint8Array({list(data)});\n')

import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[4] / 'ziran/ziran/modules/spreadsheet/tests'))
from excel_extensions import wrapped_rules
with Path('build/fixtures.ts').open('a') as output:
    output.write(f'export const extended = new Uint8Array({list(wrapped_rules())});\n')
