# Workbook integration test

Run `../../../../ziran/ziran install` here, then `./linux.sh`. Use `./linux.sh --zx`
for a quick run in the ZX interpreter. Both runs need `xdotool` and a private
Xvfb display provided by `tools/private-app`. The test uses the adjacent
`kryon/workbook` checkout for the guest, editor and legacy JSON conversion.
`fixtures.py` embeds only the three synthetic samples in the Workbook plan.
Generated files and the interpreter cache stay in `build/`.

Two launches share a private test directory. The real Werkzeug session opens
the newer of two legacy files, retries a blocked save, rejects stale edits
and navigates four documents. The guest sorts rows, pastes a formula copied
before sorting and releases obsolete ranges. The test checks unchanged source
bytes, the complete edited Android JSON, styled blanks, hidden rows, tab color,
shared formulas, literal text, cross-sheet values, exported bytes and restart.
The transfer callbacks use private selections. This does not change the
production engine or remove any package dependencies.

After a successful Linux run, `./moto.sh` packages the same ZX image for the USB
Moto e6 play. It takes the device lock, refuses an existing test installation,
verifies both launches by process ID and removes only its own debug package.
