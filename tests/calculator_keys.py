"""Check that Calculator's keys stay readable while hovered and pressed.

Run: python3 tests/calculator_keys.py [--shots DIRECTORY]
Set ZIRAN_ROOT for an SDK outside ../../ziran.
"""
import argparse
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

APP = Path(__file__).resolve().parents[1]
ROOT = Path(os.environ.get('ZIRAN_ROOT', APP / '../../ziran/ziran')).resolve()
sys.path.insert(0, str(ROOT / 'tests/ui'))
from pressed_buttons import contrast, pixels  # noqa: E402
from snackbar import Window  # noqa: E402

# Column and row of one key per style in the basic pad.
KEYS = {'=': (3, 4), 'C': (0, 0), '+': (3, 3), '7': (0, 1)}


# calculator.css: the gap above the pad and the tallest key row.
GAP, ROW = 10, 72


def readable(window, box, label, state):
    """Compare a key's face with the most different color of its label."""
    x, y, width, height = box
    face = pixels(window, box, (10, height // 2, 1, 1))[0]
    label_area = pixels(window, box, (width // 2 - 16, height // 2 - 14, 32, 28))
    ratio = max(contrast(face, color) for color in label_area)
    assert ratio >= 4.5, (state, label, round(ratio, 2), face)


def check(window, pad, theme, shots):
    left, top, width = pad
    column = (width - 3 * 8) / 4
    for label, (across, down) in KEYS.items():
        box = (int(left + across * (column + 8)), int(top + down * (ROW + 8)),
               int(column), ROW)
        center = str(box[0] + box[2] // 2), str(box[1] + box[3] // 2)
        window.tool('mousemove', '--window', window.id, '200', '20')
        time.sleep(0.3)
        readable(window, box, label, f'{theme} normal')
        window.tool('mousemove', '--window', window.id, *center)
        time.sleep(0.3)
        readable(window, box, label, f'{theme} hover')
        window.shot(shots, f'{theme}-hover-{ord(label)}.png')
        window.tool('mousedown', '1')
        time.sleep(0.3)
        readable(window, box, label, f'{theme} pressed')
        window.tool('mouseup', '1')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--shots', help='Keep screenshots in this directory')
    options = parser.parse_args()
    display = f':{90 + os.getpid() % 900}'
    server = subprocess.Popen(['Xvfb', display, '-screen', '0', '1024x900x24', '-nolisten', 'tcp'],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        with tempfile.TemporaryDirectory(prefix='calculator-') as temporary:
            image = Path(temporary) / 'keys.zx'
            subprocess.run([ROOT / 'build/ziran-compile', 'build', 'tests/calculator-keys.tsx',
                            '-o', image], cwd=APP, env={**os.environ, 'ZIRAN_ROOT': str(ROOT)},
                           check=True, stdout=subprocess.DEVNULL)
            window = Window(image, display, temporary, (400, 760), 'Calculator keys')
            try:
                for theme in ('light', 'dark'):
                    window.until(lambda: 'calculator-display' in window.state())
                    left, top, width, height = window.state()['calculator-display']
                    pad = left, top + height + GAP, width
                    check(window, pad, theme, options.shots)
                    print(f'{theme}: Calculator keys stay readable')
                    window.click('theme')
                    time.sleep(0.4)
            finally:
                window.close()
    finally:
        server.terminate()
        server.wait(10)
