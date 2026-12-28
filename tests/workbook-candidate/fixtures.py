"""Embed only the named synthetic migration fixtures, never a host data directory."""
import os
from pathlib import Path

data_home = Path(os.environ.get('XDG_DATA_HOME') or Path.home() / '.local/share')
samples = Path(os.environ.get('WORKBOOK_SAMPLES') or data_home / 'harmony/plan-reference/reference/workbook-engine/samples')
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
from io import BytesIO
from excel_extensions import fixture, wrapped_rules, custom_rules
cached = BytesIO()
fixture(cached, '<drawing r:id="r1"/>', 'cached')
with Path('build/fixtures.ts').open('a') as output:
    output.write(f'export const extended = new Uint8Array({list(wrapped_rules())});\n')
    output.write(f'export const waterfall = new Uint8Array({list(cached.getvalue())});\n')
    for name in ['customIcons', 'histogram', 'sunburst', 'cachedTree', 'clearMap', 'noMap', 'regionMap']:
        data = BytesIO()
        if name == 'customIcons':
            fixture(data, custom_rules())
        else:
            fixture(data, '<drawing r:id="r1"/>', name)
        output.write(f'export const {name} = new Uint8Array({list(data.getvalue())});\n')
