"""Measure existing idle trims in either Linux Workbook editor on private Xvfb.

python3 -B benchmarks/workbook-heap.py --run [--werkzeug] <fresh.jsonl>
Omit --run to replay the regression. --smoke only checks instrumentation.
"""
import argparse
from contextlib import ExitStack
import json
import os
from pathlib import Path
from statistics import median
import subprocess
import sys
import tempfile
import time

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[2] / 'ziran/ziran/tests/benchmarks/applications/shared-module-memory'))
from editor_cycles import (backing, check_replacement, finish_editor, guest_range, pilot,
                           sample, spreadsheet_provider)
from editor_stress import focus_editor, open_editor
from editor_lifetime import edit


def observe(log, pid):
    records = []
    for line in log:
        owner, result, *counts = map(int, line.split())
        if owner != pid or len(counts) != 10 or result not in (0, 1):
            raise ValueError('unexpected trim record')
        if counts[4] or counts[9]:
            raise RuntimeError('swap at idle trim')
        records.append([result, *counts])
    return records


def check_swap(pid, checkpoint):
    proc = Path('/proc')/str(pid)
    if not proc.exists():
        raise RuntimeError(f'editor gone at {checkpoint}')
    for peer in pilot.tree(pid):
        try:
            if pilot.rollup(peer)['SwapPss']:
                raise RuntimeError(f'swap at {checkpoint}')
        except ProcessLookupError:
            if peer == pid:
                raise


def exercise(out, smoke, repeat, werkzeug):
    def emit(**data):
        print(json.dumps(data), file=out, flush=True)

    with tempfile.TemporaryDirectory() as tmp, pilot.server() as (name, conn), ExitStack() as stack:
        probe = Path(tmp)/'trim.so'
        log = Path(tmp)/'trims'
        log.touch(mode=0o600)
        subprocess.run(['cc', '-std=c99', '-O2', '-Wall', '-Wextra', '-Werror', '-fPIC', '-shared',
                        HERE/'workbook-trim.c', '-o', probe, '-ldl'], check=True)
        kind = 'B' if werkzeug else 'A'
        editor = 'werkzeug' if werkzeug else 'standalone'
        env = pilot.profile(Path(tmp)/editor, name)
        if not werkzeug:
            pilot.native_environment(env)
        path = pilot.fixture(env, kind, 17)
        hashes = pilot.binaries(kind)
        guest = guest_range() if werkzeug else None
        launch = dict(env, LD_PRELOAD=str(probe), WORKBOOK_TRIM_LOG=str(log),
                      WORKBOOK_TRIM_TARGET='werk' if werkzeug else 'workbook.zx')
        if werkzeug:
            cmd = [pilot.HOST, '--app', 'workbook']
        else:
            launch['ZIRAN_SHARE_IMAGE'] = '1'
            cmd = [pilot.ROOT/'build/ziran-compile', 'run', 'build/workbook.zx', '--', path]
        proc = stack.enter_context(pilot.process(cmd, cwd=pilot.B if werkzeug else pilot.A, env=launch))
        app = dict(kind=kind, proc=proc, path=path, env=env, start=time.monotonic())
        pilot.opened(conn, app, set())
        app['exe'] = pilot.digest(Path('/proc')/str(proc.pid)/'exe')
        if hashes['werk' if werkzeug else 'ziran-ui'] != app['exe']:
            raise RuntimeError('executable changed at startup')
        provider = None if werkzeug else spreadsheet_provider(app)
        image = backing(app, hashes, guest)
        emit(editor=editor, hashes=hashes, provider=provider, image=image, pid=proc.pid,
             smoke=smoke, repeat=repeat)
        time.sleep(1)
        if werkzeug:
            focus_editor(conn, app)
            pilot.keys(env, 'Tab', 'Tab')
        time.sleep(2)
        check_swap(proc.pid, 'startup')
        stream = stack.enter_context(log.open())
        observe(stream, proc.pid)
        count, burst = (4, 2) if smoke else (600, 20)
        for i in range(1, count + 1):
            # Match key count and formula work while reusing the first burst's
            # rendered values. Every edit still changes A1 and creates history.
            index = (i - 1) % burst + 1 if repeat else i
            prefixes = edit(conn, app, 4000 + index)
            resources = sample(app)
            check_swap(proc.pid, f'edit {i}')
            trims = observe(stream, proc.pid)
            idle = []
            idle_wait = 0.0
            if i % burst == 0:
                start = time.monotonic()
                deadline = start + 30
                while not idle:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise RuntimeError(f'missing natural idle trim at {i}')
                    time.sleep(min(0.2, remaining))
                    idle = observe(stream, proc.pid)
                idle_wait = time.monotonic() - start
                check_swap(proc.pid, f'idle {i}')
                if backing(app, hashes, guest) != image:
                    raise RuntimeError('image changed')
            emit(round=i, resources=resources, trims=trims, idle=idle,
                 idle_wait=idle_wait, prefixes=prefixes)
        if not werkzeug and spreadsheet_provider(app) != provider:
            raise RuntimeError('spreadsheet provider changed during editing')
        finish_editor(conn, app)
        if smoke and werkzeug:
            # Re-save without typing so a blank or stale reopen cannot be
            # hidden by replacing A1 with another number.
            reopened = open_editor(stack, conn, env, kind, path)
            reopened.update(kind=kind, exe=hashes['werk'])
            if backing(reopened, hashes, guest) != image:
                raise RuntimeError('embedded editor changed on reopen')
            with path.open('rb') as old:
                pilot.keys(env, 'ctrl+s')
                check_replacement(reopened, os.fstat(old.fileno()), app['value'])
            finish_editor(conn, reopened)
            print('Embedded Workbook reopened and re-saved', app['value'])
        if pilot.binaries(kind) != hashes:
            raise RuntimeError(f'{editor} inputs changed during editing')
        emit(closed=True)


def idle_changes(rows):
    """Separate changes in arena usage from glibc's directly mapped bytes."""
    previous = None
    for row in rows:
        if row['round'] < 200 or not row['idle']:
            continue
        current = row['idle'][-1]
        if previous is not None:
            arena = current[6] - previous[6]
            mapped = current[8] - previous[8]
            yield (row['round'], arena + mapped, arena, mapped, current[9] - previous[9])
        previous = current


def report(path):
    with path.open() as stream:
        header, *rows, last = map(json.loads, stream)
    editor = header.get('editor', 'standalone')
    inputs = {'standalone': {'ziran-compile', 'ziran-ui', 'workbook.zx'},
              'werkzeug': {'werk', 'workbook.zx.bin'}}
    if editor not in inputs or set(header['hashes']) != inputs[editor]:
        raise ValueError('editor and launch inputs disagree')
    if 'editor' in header and bool(header['provider']) != (editor == 'standalone'):
        raise ValueError('unexpected spreadsheet provider')
    smoke = header['smoke']
    count, burst = (4, 2) if smoke else (600, 20)
    if last != {'closed': True} or [r['round'] for r in rows] != list(range(1, count+1)):
        raise ValueError('incomplete ledger')
    for row in rows:
        if len(row['resources']) != 4 or any(type(v) is not int or v <= 0 for v in row['resources']):
            raise ValueError('invalid resource sample')
        if bool(row['idle']) != (row['round'] % burst == 0):
            raise ValueError('wrong idle checkpoint')
        for trim in row['trims'] + row['idle']:
            if (len(trim) != 11 or trim[0] not in (0, 1) or trim[5] or trim[10]
                    or any(type(v) is not int or v < 0 for v in trim)):
                raise ValueError('invalid or swapped trim')
    print(editor, 'smoke' if smoke else 'full', 'repeated' if header.get('repeat') else 'varying')
    print('end, median active private KiB, before/after trim private KiB, '
          'before/after allocated KiB, after free KiB, returned KiB')
    windows = []
    width = 2 if smoke else 100
    for end in range(width, count + 1, width):
        block = rows[end-width:end]
        trims = [r['idle'][-1] for r in block if r['idle']]
        # hblkhd counts separate glibc mmap allocations outside uordblks.
        stats = [(t[4], t[9], (t[1]+t[3])/1024, (t[6]+t[8])/1024, t[7]/1024, t[4]-t[9])
                 for t in trims]
        window = list(map(median, zip(*stats)))
        windows.append(window)
        print(end, median(r['resources'][3] for r in block), *window)
    if smoke:
        return
    changes = list(idle_changes(rows))
    print('largest post-warmup changes, end, allocated KiB, arena KiB, mapped KiB, private KiB')
    for label, field in (('allocated', 1), ('arena', 2)):
        end, total, arena, mapped, private = max(changes, key=lambda change: change[field])
        print(label, end, total/1024, arena/1024, mapped/1024, private)
    resources = [row['resources'][:3] for row in rows[200:]]
    ranges = [(min(values), max(values)) for values in zip(*resources)]
    print('post-warmup ranges for descriptors, threads and mappings', *ranges)
    # Allow a full second history turnover after the 100-step undo budget.
    # Compare glibc occupancy separately from pages it can reuse or release.
    if windows[-1][3] - windows[2][3] > 2048:
        raise RuntimeError('post-warmup glibc allocations grew over 2 MiB')
    if median(w[-1] for w in windows[2:]) <= 0:
        raise RuntimeError('no measurable idle reclamation')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ledger', type=Path)
    parser.add_argument('--run', action='store_true')
    parser.add_argument('--werkzeug', action='store_true', help='exercise the embedded Workbook guest')
    parser.add_argument('--smoke', action='store_true')
    parser.add_argument('--repeat', action='store_true', help='cycle the first burst of values')
    args = parser.parse_args()
    if args.run:
        if not __debug__:
            raise RuntimeError('enable assertions')
        os.umask(0o077)
        for key in ('ZX_BENCH_STATIC_IMAGE', 'ZX_BENCH_BORROW_GUEST', 'ZIRAN_SHARE_IMAGE'):
            os.environ.pop(key, None)
        with args.ledger.open('x') as out:
            exercise(out, args.smoke, args.repeat, args.werkzeug)
    report(args.ledger)
