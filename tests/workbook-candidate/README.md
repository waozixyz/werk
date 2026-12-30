# Workbook integration test

Run `./cached-tree.sh` to check the main lock against pinned Git manifests, cached and edited sunburst labels, uneven hierarchies, map boundaries and missing geometry, guest draft retention, export guards and source protection in a fresh temporary directory without starting the upgrade scenario.

Run `../../../../ziran/ziran/ziran install` here, then `./linux.sh`. Use `./linux.sh --zx`
for a quick run in the ZX interpreter. Both runs need `xdotool` and a private
Xvfb display provided by `tools/private-app`. The test uses the adjacent
`kryon/workbook` checkout for the guest, editor and legacy JSON conversion.
`fixtures.py` generates three synthetic Workbook inputs and
XLSX files with wrapped and custom x14 rules, a cached waterfall subtotal,
histogram limits, a multilevel sunburst and offline region boundaries.
Generated files and the interpreter cache stay in `build/`.

Two launches share a private test directory. The real Werkzeug session opens
the newer of two legacy files, retries a blocked save, rejects stale edits
and navigates four documents. Refusing the XLSX and an unsupported cached array
formula must leave the active slot, its pending edit and the original bytes intact.
The next supported import must still succeed. The guest sorts rows, pastes a formula copied
before sorting and releases obsolete ranges. The test checks unchanged source
bytes, the converted Android document, styled blanks, hidden rows, tab color,
shared formulas, literal text, cross-sheet values, exported bytes and restart.
Linux cancels and then completes both Open and Save As in the GTK file
chooser. On Moto the completed transfers use private files. On restart both
platforms cancel the real Open and Save As dialogs with a draft pending and
verify that neither the draft nor the saved bytes changed. The Moto check
only sends Back after confirming the test requested the system chooser and
that it has focus. It never selects a file or destination on the device.
The session uses the production Spreadsheet engine, broker and storage code.
The APK has a dedicated test identity and never opens the installed app’s data.

After a successful Linux run, `./moto.sh` packages the same ZX image for the USB
Moto e6 play. It takes the device lock, refuses an existing test installation,
verifies both launches by process ID and removes only its own debug package.
When build and USB slots are separate, run `./moto.sh --build-only` first and
`./moto.sh --device-only` at device handoff. Both compare the APK payload to
`build/upgrade.zx` before any device access.
