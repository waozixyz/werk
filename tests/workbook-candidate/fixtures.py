"""Embed synthetic Workbook inputs without opening a host data directory."""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[4] / 'kryon/workbook/tests'))
from synthetic_workbooks import draft, gnumeric

Path('build').mkdir(exist_ok=True)
with Path('build/fixtures.ts').open('w') as output:
    for name, data in [('old', gnumeric('werkzeug')), ('shop', gnumeric('linux')), ('android', draft(True))]:
        output.write(f'export const {name} = new Uint8Array({list(data)});\n')

sys.path.insert(0, str(Path(__file__).resolve().parents[4] / 'ziran/ziran/modules/spreadsheet/tests'))
from io import BytesIO
from excel_extensions import fixture, wrapped_rules, custom_rules
cached = BytesIO()
fixture(cached, '<drawing r:id="r1"/>', 'cached')
with Path('build/fixtures.ts').open('a') as output:
    output.write(f'export const extended = new Uint8Array({list(wrapped_rules())});\n')
    output.write(f'export const waterfall = new Uint8Array({list(cached.getvalue())});\n')
    for name in ['customIcons', 'histogram', 'sunburst', 'cachedTree', 'liveTree', 'unevenTree', 'clearMap', 'noMap', 'regionMap']:
        data = BytesIO()
        if name == 'customIcons':
            fixture(data, custom_rules())
        else:
            fixture(data, '<drawing r:id="r1"/>', name)
        output.write(f'export const {name} = new Uint8Array({list(data.getvalue())});\n')
