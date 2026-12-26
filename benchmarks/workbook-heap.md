# Standalone Workbook memory after repeated edits

Run from Werkzeug with the current sibling Linux Ziran and Workbook builds, the editor benchmark dependencies, glibc with `mallinfo2` and a C compiler.

```sh
python3 -B benchmarks/workbook-heap.py --run benchmarks/new-heap.jsonl
python3 -B benchmarks/workbook-heap.py benchmarks/new-heap.jsonl
```

Use `--run --smoke` with a fresh filename for four edits and two idle checkpoints. It checks instrumentation only. The full test edits A1 and verifies A1 and its dependent B1 through an independent file conversion on every save. It uses private Xvfb and a synthetic Gnumeric file. It opts only the disposable standalone launch into `ZIRAN_SHARE_IMAGE=1`, verifies the sealed image mapping and checks that the process closes and the last save survives. No guest or other editor runs in this measurement.

`workbook-trim.c` forwards the existing `malloc_trim` calls from the X11 event pump. It adds no trim, background sampler or application code. The temporary probe is preloaded for the launcher and runs its measurements only for `workbook.zx`. The native pump normally trims after one quiet second. Each block of 20 edits ends with two seconds of idle time. Any trim observed during active editing is recorded separately. The 600 edits cover six turnovers of the 100-step undo budget for this two-cell document.

## Reading a ledger

- `resources` contains process-tree descriptor, thread and mapping counts and private KiB after independent readback. It includes executable and non-heap pages. `prefixes` lists intermediate autosaves observed by the shared editor driver.
- `trims` and `idle` contain the trim return value followed by two groups of five fields, before and after the call. Each group records glibc `uordblks`, `fordblks`, `hblkhd` in bytes, then private KiB and SwapPss KiB. The driver aborts on observed swap. Retain rejected trials separately.
- The report uses the last natural idle trim of each block. It sums allocated arena space and separately mapped glibc allocations. Thread caches can count as allocated. Free arena bytes can already have been discarded by the kernel, so they cannot be added to resident memory. A fall in private KiB with unchanged allocated bytes measures resident pages reclaimed without freeing application objects. Sampling spans the real call, so concurrent renderer activity can affect individual deltas.
- Each 100-edit window reports median active private memory and medians from five idle checkpoints. After two warmup windows the regression flags more than 2 MiB growth in median allocated bytes between windows three and six, or no positive median idle reclamation across the four windows. This is a diagnostic threshold for this workload. Smaller trends still merit inspection. An allocator plateau cannot rule out every leak, identify individual call stacks or explain other allocators.
