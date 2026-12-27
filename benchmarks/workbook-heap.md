# Workbook memory after repeated edits in Linux editors

Run from Werkzeug with the current sibling Linux Ziran and Workbook builds, the editor benchmark dependencies, glibc with `mallinfo2` and a C compiler.

```sh
python3 -B benchmarks/workbook-heap.py --run benchmarks/new-heap.jsonl
python3 -B benchmarks/workbook-heap.py benchmarks/new-heap.jsonl
python3 -B benchmarks/workbook-heap.py --run --werkzeug benchmarks/new-guest.jsonl
```

Warm the standalone renderer before starting. New `provider` records identify the standalone spreadsheet adapter. With the shared Spreadsheet engine inside the ZX image, the adapter is the mapped image backing itself: the driver digests the sealed memfd contents when the launch opts in, or the private `workbook.zx` file, checking device and inode and refusing ambiguity or a replaced file. Earlier ledgers identified the separate Gnumeric provider library by cache key and SHA-256 and lack this field, so they are only comparable within their original measurements. A changed adapter or a changed launcher, renderer or Workbook image invalidates a run.

Use `--run --smoke` with a fresh filename for four edits and two idle checkpoints. In embedded smoke mode the driver also relaunches the same guest and re-saves without typing, then verifies both cells after close. Smoke runs do not measure long-term growth. The full test edits A1 and verifies A1 and its dependent B1 through an independent file conversion on every save. It uses private Xvfb and a synthetic Gnumeric file. It opts only the disposable standalone launch into `ZIRAN_SHARE_IMAGE=1`, verifies the sealed image mapping and checks that the process closes and the last save survives. Use `--werkzeug` to launch the native host with its embedded guest and the same edits and idle checkpoints. The driver locates the exact guest bytes in the executable and verifies the read-only mapping and both file hashes. Each run starts one editor. Before the idle checkpoints learned to wait, a machine whose other suites saturated the CPU could delay the pump's quiet second past the old fixed pause; the rejected ledgers `engine-idle-trim-20` and `engine-repeat-trim-60` and the 360-round attempt record that era.

`workbook-trim.c` forwards the existing `malloc_trim` calls from the X11 event pump. It adds no trim, background sampler or application code. The temporary probe measures only the selected `workbook.zx` or `werk` process. The driver checks the PID of every record and checks for swap across the process tree at startup, after each edit and after each idle pause. The native pump normally trims after one quiet second. After each block of 20 edits, the driver polls the log every 0.2 seconds for a natural idle trim and fails if none appears within 30 seconds. Each round records the elapsed wait in seconds as `idle_wait` (zero between checkpoints). Any trim observed during active editing is recorded separately. The 600 edits cover six turnovers of the 100-step undo budget for this two-cell document.

## Reading a ledger

- `resources` contains process-tree descriptor, thread and mapping counts and private KiB after independent readback. It includes executable and non-heap pages. `prefixes` lists intermediate autosaves observed by the shared editor driver.
- `trims` and `idle` contain the trim return value followed by two groups of five fields, before and after the call. Each group records glibc `uordblks`, `fordblks`, `hblkhd` in bytes, then private KiB and SwapPss KiB. The driver aborts on observed swap. Retain rejected trials separately.
- The report uses the last natural idle trim of each block. It sums allocated arena space and separately mapped glibc allocations. Thread caches can count as allocated. Free arena bytes can already have been discarded by the kernel, so they cannot be added to resident memory. A fall in private KiB with unchanged allocated bytes measures resident pages reclaimed without freeing application objects. Sampling spans the real call, so concurrent renderer activity can affect individual deltas.
- Each 100-edit window reports median active private memory and medians from five idle checkpoints. After two warmup windows the regression flags more than 2 MiB growth in median allocated bytes between windows three and six, or no positive median idle reclamation across the four windows. This is a diagnostic threshold for this workload. Smaller trends still merit inspection. An allocator plateau cannot rule out every leak, identify individual call stacks or explain other allocators.

## Varying and repeated values

Use `--run --repeat` with a new filename for the control. It cycles 4001–4020 thirty times. The ordinary run uses 4001–4600. Both change A1 on every edit with four digits and an unchanged formula, the same save and readback sequence, undo budget and idle schedule. Distinct rendered text, history contents and number formatting inputs vary, so a difference cannot on its own be attributed to one cache.

The [varying run](workbook-heap.jsonl) passed with zero measured swap. All 30 paired samples had identical glibc occupancy in bytes across the trim. From windows three to six, median active private memory moved from 95,088 to 95,066 KiB and post-trim private memory from 90,108 to 89,908 KiB. Median glibc occupancy rose from 128,809 to 129,490 KiB. This is a resident plateau with smaller underlying allocation growth. Median pages reclaimed per window ranged from 4,964 to 9,768 KiB.

The [repeated control](workbook-heap-repeat.jsonl) passed 600 edits without sampled swap. The image and renderer hashes match the varying run. The launcher hash differs, so use within-process changes only. Every one of the 60 scheduled trims across the two runs reduced private memory with exactly unchanged glibc occupancy. The control also recorded one incidental trim while editing.

| Median KiB | 201–300 | 301–400 | 401–500 | 501–600 |
| --- | ---: | ---: | ---: | ---: |
| Varying active private | 95,088 | 90,782 | 95,180 | 95,066 |
| Varying post-trim private | 90,108 | 90,212 | 89,696 | 89,908 |
| Varying glibc allocated | 128,809 | 128,931 | 129,386 | 129,490 |
| Repeated active private | 85,814 | 85,382 | 87,340 | 87,246 |
| Repeated post-trim private | 84,464 | 82,624 | 83,160 | 83,132 |
| Repeated glibc allocated | 127,704 | 127,703 | 128,398 | 128,368 |

An exploratory allocation trace saw additional small `gpu_image_create` buffers with changing values. The X11 text cache in `src/platform/x11/gpu_text.c` evicts by set and caps its pixel budget at 32 MiB across 4,096 slots. The trace stopped on swap at edit 400 and is excluded from the comparisons. Even with repeated values, glibc occupancy increased by 664 KiB from window three to six, mostly in a step around edit 400. Distinct text alone therefore does not explain all retained space. Exact ownership of that smaller step remains unassigned.

The final two windows are consistent with a short plateau. Active private medians decreased by 114 and 94 KiB respectively. Allocated medians changed by +103 and −30 KiB. This supports reclamation of transient resident pages and a smaller, persistent allocation increase over the wider interval. It does not establish an indefinite plateau or a production leak. No additional trimming, undo reduction or loader change is justified by these samples.

The [compact undo smoke check](workbook-heap-compact-smoke.jsonl) used standalone Workbook `9e34706e` and Gnumeric provider `a3a976f7`. All four edits survived independent readback and both idle checks had zero sampled swap. Replay with `python3 -B benchmarks/workbook-heap.py benchmarks/workbook-heap-compact-smoke.jsonl`. Four edits cannot establish a plateau or a reduction in total private memory.

## Matching the two editor paths

The [standalone](workbook-heap-release-smoke.jsonl) and [Werkzeug](workbook-heap-werkzeug-smoke.jsonl) smoke checks each completed four real edits, independent file checks and two natural trims with the new history code. The two Linux binaries both contain explicit range and snapshot release. Run `python3 -B tests/workbook-heap.py` to replay them and verify rejection of mismatched launch inputs, missing samples, swapped trims and other processes' records. These short checks establish instrumentation only.

The [first standalone attempt](rejected/standalone-swap-320.jsonl) stopped on process-tree swap after the idle pause at edit 320. It contains 319 completed rows and no close record. Exclude it from all memory comparisons.

## Locating growth between idle checkpoints

For either editor, full replay now reports the largest changes in total glibc allocations and arena use between successive idle checkpoints starting at edit 200. Each row includes the corresponding change in directly mapped glibc allocations and private memory. It also gives descriptor, thread and mapping ranges over edits 201–600. These diagnostics leave the window-based regression checks unchanged.

In the historical [repeated-value trace](workbook-heap-repeat.jsonl), the largest net increase occurred between edits 380 and 400. Allocated arena bytes increased by 604.77 KiB, directly mapped bytes were unchanged and private memory rose 668 KiB. The largest arena increase occurred later, between edits 440 and 460. Arena use rose 1,025.5 KiB while directly mapped allocations fell 1,032 KiB. Net allocated space fell 6.5 KiB. Descriptor, thread and mapping counts stayed at 31, 74 and 1,393. Investigate the earlier interval for allocation ownership. These historical samples cannot identify the retaining code or establish current editor behavior.

A [second standalone attempt](rejected/standalone-swap-399.jsonl) with the rebuilt Workbook and provider `f2b690a2` detected process-tree swap after editing cell A1 at round 399. It has 398 complete rounds and no close record. Neither incomplete attempt enters the results.

## Migrated engine traces

The first complete standalone ledger on the shared Spreadsheet engine is [workbook-heap-engine-1227.jsonl](workbook-heap-engine-1227.jsonl). Its `provider` record is the mapped image itself, digest `53ffa50b`, matching the launch `workbook.zx` hash; launcher and renderer hashes are in the header. It completed 600 edits and all 30 natural idle trims with zero sampled swap and a clean close. One earlier attempt was rejected for a missed idle trim while a coverage suite saturated the CPU (`rejected/engine-idle-trim-20.jsonl`), and another for a transient child exiting mid-sample before the samplers learned to resample; it kept no rows.

| Median KiB | 100 | 200 | 300 | 400 | 500 | 600 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Active private | 100,428 | 105,266 | 104,876 | 103,784 | 104,018 | 103,852 |
| Post-trim private | 94,280 | 94,176 | 93,536 | 91,620 | 92,712 | 92,012 |
| Allocated | 135,555 | 135,494 | 135,133 | 135,152 | 135,163 | 135,176 |

From windows three to six, median allocated bytes rose 43 KiB, far below the 2 MiB regression gate, and median post-trim private memory fell by over 1.5 MiB. The largest post-warmup change between idle checkpoints was +131.6 KiB of arena with private memory down 392 KiB. Descriptor, thread and mapping ranges over edits 201–600 were 30–31, 37 and 1,226. This ledger is comparable only within itself: earlier ledgers used the Gnumeric provider and different inputs.

The [repeated-value control](workbook-heap-engine-repeat-1227.jsonl) on the same engine completed 600 edits and all 30 idle trims under the waiting checkpoints with zero sampled swap and a clean close. Median active private stayed between 98,992 and 100,816 KiB; allocated moved from 133,958 KiB at window three to 134,331 KiB at window six, a 374 KiB rise against the 2 MiB gate. The largest post-warmup step was +365.8 KiB of arena at edit 320 with private memory down 340 KiB; the largest arena rise at edit 300 (+1,089 KiB) was offset by −1,032 KiB of directly mapped allocations. Descriptor, thread and mapping ranges were 30–31, 37 and 1,224–1,226. Neither trace shows rising standalone memory during real editing.

## Embedded Workbook on the shared Spreadsheet engine

The [guest run](workbook-heap-werkzeug-engine.jsonl) used Linux host `c3a596f6` and embedded guest `fc766f76` after the SDK move. All 600 saves, 30 idle checkpoints and final close passed with no sampled swap. Across 100-edit windows three to six, median post-trim allocation fell from 185,086 to 184,798 KiB and private memory fell from 185,240 to 172,640 KiB. The largest arena increase (+3,679 KiB at edit 580) reversed by edit 600. After warmup the host tree had 34–35 descriptors, 75 threads and 1,229 mappings. Exclude the [first attempt](rejected/werkzeug-engine-swap-549.jsonl) because swap was detected at edit 549.

The [mixed lifetime run](editor-lifetime-engine.jsonl) used the same host and guest with standalone image `59851b99`. Run `python3 -B ../../ziran/ziran/tests/benchmarks/applications/shared-module-memory/editor_lifetime.py benchmarks/editor-lifetime-engine.jsonl` to replay. Both survivors completed 240 rounds after the first pair closed. The 485 saves include the final guest save after standalone exit. All five launch hashes stayed fixed and neither editor tree showed swap. Combined sampled PSS had a median of 340,639.5 KiB and a maximum of 413,160 KiB. Median descriptors and threads held at 24 and 69 for standalone and 28 and 75 for Werkzeug. Across the last three 40-round windows, median active private memory rose 2,882 KiB for standalone and 550 KiB for Werkzeug. Final idle samples were 92,752 and 180,276 KiB. These samples do not establish peak memory, latency or rollout eligibility.
