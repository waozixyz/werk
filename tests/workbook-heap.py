"""Replay a real trace and check that invalid Workbook heap evidence is rejected."""
from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import runpy
import tempfile

HERE = Path(__file__).resolve().parents[1] / 'benchmarks'
probe = runpy.run_path(str(HERE / 'workbook-heap.py'))


def reject(call, error):
    try:
        call()
    except (ValueError, RuntimeError) as exc:
        assert error in str(exc), exc
    else:
        raise AssertionError(f'accepted {error}')


def exercise(ledger):
    with ledger.open() as stream:
        valid = list(map(json.loads, stream))
    with tempfile.TemporaryDirectory() as tmp, redirect_stdout(StringIO()):
        probe['report'](ledger)
        path = Path(tmp) / 'invalid.jsonl'

        def mutated(index, error, **changes):
            rows = list(valid)
            rows[index] = dict(rows[index], **changes)
            path.write_text(''.join(json.dumps(row) + '\n' for row in rows))
            reject(lambda: probe['report'](path), error)

        other = 'standalone' if valid[0]['editor'] == 'werkzeug' else 'werkzeug'
        mutated(0, 'inputs disagree', editor=other)
        mutated(0, 'spreadsheet provider', provider=None if valid[0]['provider'] else {'key': 'unexpected'})
        mutated(1, 'invalid resource', resources=[1, 1, 1, -1])
        mutated(2, 'idle checkpoint', idle=[])
        mutated(-1, 'incomplete', closed=False)
        for index in (5, 10):
            trim = valid[2]['idle'][-1].copy()
            trim[index] = 1
            mutated(2, 'swapped', idle=[trim])
        owner = valid[0]['pid']
        record = ' '.join(map(str, [owner, *valid[2]['idle'][-1]]))
        reject(lambda: probe['observe']([record], owner + 1), 'unexpected trim record')


def check_idle_changes():
    with (HERE / 'workbook-heap-repeat.jsonl').open() as stream:
        _, *rows, _ = map(json.loads, stream)
    changes = list(probe['idle_changes'](rows))
    assert [change[0] for change in changes] == list(range(220, 601, 20))
    end, total, arena, mapped, private = max(changes, key=lambda change: change[1])
    assert end == 400 and total == arena == 619280
    assert mapped == 0 and private == 668
    end, total, arena, mapped, private = max(changes, key=lambda change: change[2])
    assert end == 460 and arena > 1024 * 1024 and mapped == -1032 * 1024
    assert total == -6656 and private == -96


if __name__ == '__main__':
    check_idle_changes()
    for name in ('release', 'werkzeug'):
        exercise(HERE / f'workbook-heap-{name}-smoke.jsonl')
    print('PASS both editors, wrong inputs, missing samples, swap and foreign trim records')
