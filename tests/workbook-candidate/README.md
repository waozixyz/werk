# Workbook storage upgrade test

Run `../../../../ziran/ziran install` here, then `./linux.sh`. It builds a
private candidate from the pinned Spreadsheet engine and Werkzeug's
`host/workbook-storage.ts`. The two launches share one isolated data folder.
`fixtures.py` reads the three synthetic files in the Workbook plan. Generated
fixture bytes stay under `build/`.

The test checks both timestamp orderings, a blocked JSON write, retry, unchanged
originals, shared formulas in a gzip document, literal text, styled blanks, a
hidden row, tab color and the cross-sheet result after restart. The JSON mapping
in this test covers the named fixtures only. Production host selection, picker,
printing and package dependencies are unchanged.
