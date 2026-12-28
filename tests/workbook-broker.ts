// ../../ziran/ziran/ziran build tests/workbook-broker.ts --target native -o "$d/broker"
// WERK_DATA="$d/data" "$d/broker"   # use a fresh directory for each run
// Set SAMPLES to ${XDG_DATA_HOME:-$HOME/.local/share}/harmony/plan-reference/reference/workbook-engine/samples to include the chart fixtures.
import { parseJson, print } from "ziran";
import { access, env, mkdir, readText, rename } from "ziran/process/process";
import type { SheetChart } from "ziran/spreadsheet/workbook";
import { openDocument } from "../host/workbook-storage";
import { nativeWorkbook } from "../host/native-workbook";

function check(ok: boolean, label: string): void {
  if (!ok) throw new Error(label);
}

const root = env("WERK_DATA");
if (!root || !root.startsWith("/") || access(root) || !mkdir(root)) {
  throw new Error("Set WERK_DATA to a new absolute directory");
}
const dir = root + "/apps/workbook/documents/";
const pointer = dir + "active.txt";
let session = nativeWorkbook(() => false);

function request(op: string, id = 0, args: unknown[] = []): unknown {
  const raw = session.broker("workbook-document", JSON.stringify({ op, id, args }));
  if (!raw) throw new Error(op + " missing reply");
  const parsed = parseJson(raw);
  if (!parsed.ok) throw new Error(op + " invalid reply");
  const reply = parsed.value as { ok: boolean; value?: unknown };
  return reply.ok ? reply.value : undefined;
}

function current(name: string): number {
  const doc = request("document") as { id: number; name: string };
  check(!!doc && doc.name === name && doc.id > 0, "expected " + name);
  return doc.id;
}

function writeCell(id: number, text: string): void {
  if (request("sheetCount", id) === 0) {
    check(request("addSheet", id, ["Sheet1"]) === true, "add sheet");
  }
  check(request("setCell", id, [0, 0, 0, text]) === true, "write " + text);
  check(request("save", id) === true, "save " + text);
}

function expectCell(id: number, text: string): void {
  check(request("cellText", id, [0, 0, 0]) === text, "expected A1 = " + text);
}

const first = "workbook.gnumeric";
const second = "2-" + first;
const a = current(first);
check(!session.hasPrevious() && !session.hasNext(), "initial navigation");
writeCell(a, "alpha");
check(request("renameSheet", a, [0, 123]) === undefined, "invalid sheet name type");
check(request("renameSheet", a, [0, "Original"]) === true, "rename sheet");
check(request("duplicateSheet", a, [0, "Copy"]) === true, "duplicate sheet");
check(request("moveSheet", a, [1, 0]) === true, "move sheet");
check(request("sheetName", a, [0]) === "Copy", "moved sheet");
expectCell(a, "alpha");
check(request("deleteSheet", a, [1]) === true, "delete original");
check(request("setSheetTabColor", a, [0, 0xff3366ff]) === true, "color sheet");
check(request("save", a) === true, "save tab changes");
const snapshot = request("snapshot", a) as { token: number };
const range = request("copyRange", a, [0, 0, 0, 0, 0]) as { token: number };
check(snapshot.token > 0 && range.token > 0, "first document handles");
check(request("newDocument") === true, "create second workbook");
const b = current(second);
check(b !== a && session.hasPrevious() && !session.hasNext(), "second navigation");
check(request("cellCount", b) === 0, "new document is empty");
writeCell(b, "beta");
check(request("setCell", a, [0, 0, 0, "stale"]) === undefined, "stale edit");
check(request("free", a) === undefined, "stale close");
const liveSnapshot = request("snapshot", b) as { token: number };
const liveRange = request("copyRange", b, [0, 0, 0, 0, 0]) as { token: number };
check(liveSnapshot.token > 0 && liveRange.token > 0, "second document handles");
check(request("restore", b, [snapshot.token]) === undefined, "foreign snapshot");
check(request("pasteRange", b, [0, 0, 0, range.token]) === false, "foreign range");
expectCell(b, "beta");

check(request("setCell", b, [0, 0, 0, "draft"]) === true, "unsaved edit");
const draft = request("copyRange", b, [0, 0, 0, 0, 0]) as { token: number };
check(request("pasteRange", b, [0, 0, 0, liveRange.token]) === true, "paste earlier range");
expectCell(b, "beta");
check(request("releaseRange", b, [liveRange.token]) === true, "release earlier range");
check(request("releaseRange", b, [liveRange.token]) === false, "double release");
check(request("pasteRange", b, [0, 0, 0, liveRange.token]) === false, "released range");
check(request("pasteRange", b, [0, 0, 0, draft.token]) === true, "paste surviving range");
expectCell(b, "draft");
check(mkdir(pointer + ".tmp"), "obstruct activation");
check(!session.move(-1), "switch should fail");
check(request("newDocument") === false, "creation should fail");
check(current(second) === b && !session.hasNext(), "preserve active ID and slots");
check(!access(dir + "3-" + first) && readText(pointer, 20) === "1", "rollback");
expectCell(b, "draft");
check(request("restore", b, [liveSnapshot.token]) === true, "retain snapshot");
expectCell(b, "beta");
// A full history must reject new requests without invalidating any live entry.
// Reusing its storage must never grant access through an old token.
const held: number[] = [];
for (let i = 1; i < 128; i++) {
  const step = request("snapshot", b) as { token: number };
  check(step.token > liveSnapshot.token, "fill snapshot slots");
  held.push(step.token);
}
check(request("snapshot", b) === undefined, "snapshot limit");
check(request("releaseSnapshot", a, [liveSnapshot.token]) === undefined, "foreign release");
check(request("restore", b, [liveSnapshot.token]) === true, "survive full history");
check(request("releaseSnapshot", b, [liveSnapshot.token]) === true, "release snapshot");
const replacement = request("snapshot", b) as { token: number };
check(replacement.token > held[held.length - 1], "fresh replacement token");
check(request("releaseSnapshot", b, [liveSnapshot.token]) === undefined, "stale release");
check(request("restore", b, [liveSnapshot.token]) === undefined, "stale restore");
check(request("restore", b, [replacement.token]) === true, "restore replacement");
for (const token of held) {
  check(request("releaseSnapshot", b, [token]) === true, "release held snapshot");
}
expectCell(b, "beta");
check(rename(pointer + ".tmp", root + "/blocked"), "clear obstruction");
session.close();
session = nativeWorkbook(() => false);
expectCell(current(second), "beta");
check(session.move(-1) && !session.hasPrevious() && session.hasNext(), "previous");
const original = current(first);
expectCell(original, "alpha");
check(request("sheetName", original, [0]) === "Copy", "reopened sheet");
const color = request("sheetTabColor", original, [0]) as { bgRgba: number };
check(color?.bgRgba === 0xff3366ff, "reopened tab color");
check(session.move(1), "next");
expectCell(current(second), "beta");
check(session.move(-1), "return to first");
session.close();
session = nativeWorkbook(() => false);
expectCell(current(first), "alpha");
// Creating from an earlier slot must skip the existing second workbook.
check(request("newDocument") === true, "append from first");
const third = current("3-" + first);
writeCell(third, "123");
check(request("setCell", third, [0, 1, 0, "=A1*2"]) === true, "enter formula");
request("evaluateChanged", third, [0]);
check(request("cellDisplay", third, [0, 1, 0]) === "246", "initial calculation");
check(request("save", third) === true, "save formula");
check(session.move(-1), "previous from third");
expectCell(current(second), "beta");
check(session.move(1), "return to third");
const reopened = current("3-" + first);
check(request("cellText", reopened, [0, 1, 0]) === "=A1*2", "formula after switch");
writeCell(reopened, "321");
session.close();
session = nativeWorkbook(() => false);
const restored = current("3-" + first);
expectCell(restored, "321");
check(request("cellText", restored, [0, 1, 0]) === "=A1*2", "formula after restart");
check(request("cellDisplay", restored, [0, 1, 0]) === "642", "result after restart");
session.close();
// Optional synthetic LibreOffice and Gnumeric fixtures from the migration suite.
const samples = env("SAMPLES");
if (samples) {
  session = nativeWorkbook(() => false);
  check(session.importDocument(samples + "/charts/charts.gnumeric"), "import charts");
  const name = "4-" + first;
  for (let pass = 0; pass < 2; pass++) {
    const id = current(name);
    check(request("sheetCount", id) === 32, "chart sheets");
    for (let sheet = 1; sheet <= 31; sheet++) {
      check(request("chartCount", id, [sheet]) === 1, "graph container");
      const chart = request("chart", id, [sheet, 0]) as SheetChart | null;
      const bounds = request("chartBounds", id, [sheet, 0]) as {
        leftPts: number; topPts: number; rightPts: number; bottomPts: number;
      } | null;
      // The fixture converter wrote empty containers for 3D, stock and surface plots.
      if ((sheet >= 15 && sheet <= 18) || (sheet >= 26 && sheet <= 28)) {
        check(chart === null && bounds === null, "empty graph");
        continue;
      }
      if (!chart || !bounds) throw new Error("Missing graph on sheet " + sheet);
      check(chart.left === bounds.leftPts && chart.top === bounds.topPts &&
        chart.right === bounds.rightPts && chart.bottom === bounds.bottomPts &&
        chart.right > chart.left && chart.bottom > chart.top, "chart layout");
      if (sheet === 1) {
        const values = chart.plots[0].series[0].values;
        check(values[0] === 2 && values[1] === 4, "chart values");
      }
    }
    session.close();
    session = nativeWorkbook(() => false);
  }
  // The XLSX has live stock and surface plots. A standard Gnumeric conversion
  // would lose them. Keep both the user's current document and the input.
  const xlsx = samples + "/charts/charts.xlsx";
  const source = openDocument(xlsx);
  if (!source) throw new Error("Cannot open Excel chart source");
  check(source.chart(26, 0)?.plots[0].kind === "stock", "stock plot");
  check(source.fileBytes("out.gnumeric") === null, "lossy export blocked");
  source.free();
  const active = current(name);
  check(!session.importDocument(xlsx), "lossy private conversion blocked");
  check(current(name) === active && !session.hasNext(), "chart document retained");
  session.close();
  print("Chart layout, reopen and lossy conversion checks passed");
}
print("Workbook broker checks passed");
