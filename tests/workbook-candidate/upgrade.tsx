// Synthetic files only. Exercise the guest protocol and the real document slots
// with native cancellation on both platforms and private file transfers on Moto.
import { parseJson, print } from "ziran";
import { decodeUtf8, encodeUtf8 } from "ziran/text/utf8";
import { fileLibrary } from "ziran/files/workspace";
import type { Workbook as HostBook } from "../../host/workbook";
import { privateDocumentPath } from "ziran/private-storage/scope";
import { access, atomicWrite, env, mkdir, readRegular, readText, rename, sleep } from "ziran/process/process";
import { createWorkbook, openWorkbook, type Workbook } from "ziran/spreadsheet/workbook";
import { legacySheets, openLegacyJson } from "../../../../kryon/workbook/src/candidate/legacy";
import { sortSelection } from "../../../../kryon/workbook/src/actions";
import { createState } from "../../../../kryon/workbook/src/state";
import { adoptDocument } from "../../../../kryon/workbook/src/document";
import { connectGuest } from "../../../../kryon/workbook/tests/candidate/guest";
import { dataTree } from "../../host/data";
import { workbookSession } from "../../host/workbook";
import { saveWorkbookJson, workbookSource } from "../../host/workbook-storage";
import { old, shop, android } from "./build/fixtures";

function check(ok: boolean, label: string): void {
  if (!ok) throw new Error("Upgrade failed at " + label);
}
const folder = fileLibrary("werkzeug-upgrade-test");
const picker = env("WERK_UPGRADE_PICKER");
const root = (picker || folder.root()) + "/";
const exported = root + "exported.gnumeric";
// This entry is never a production application. Even a direct launch must not
// resolve the normal desktop profile or its WERK_DATA override.
dataTree.desktopDirectory = "werk-upgrade-test";
dataTree.desktopOverride = "WERK_UPGRADE_TEST_DATA";
function slot(name: string): string {
  const path = privateDocumentPath(dataTree, ["apps", "workbook", "documents"], name);
  if (!path) throw new Error("Missing private workspace");
  return path;
}
const legacy = slot("workbook.gnumeric");
const json = slot("workbook.json");
const second = slot("2-workbook.json");
const predecessor = slot("2-workbook.gnumeric");
function bytes(path: string): Uint8Array {
  const data = readRegular(path, 1048576);
  if (!data) throw new Error("Missing test file " + path);
  return data;
}
function unchanged(path: string, expected: Uint8Array): void {
  const data = bytes(path);
  check(data.length === expected.length, "length " + path);
  for (let i = 0; i < data.length; i++) {
    if (data[i] !== expected[i]) throw new Error("Changed byte in " + path);
  }
}
let staged = "";
function adapt(book: Workbook): HostBook {
  const host = book as unknown as HostBook;
  host.isOds = () => false;
  host.chartPng = () => null;
  host.chartBounds = (sheet, index) => {
    const chart = book.chart(sheet, index);
    return chart && { leftPts: chart.left, topPts: chart.top, rightPts: chart.right, bottomPts: chart.bottom };
  };
  host.save = (path) => {
    try {
      if (path.endsWith(".json")) return saveWorkbookJson(path, legacySheets(book));
      staged = path;
      const data = book.fileBytes(path);
      if (!data) return false;
      atomicWrite(path, data);
      return true;
    } catch {
      return false;
    }
  };
  return host;
}
function open(path: string): HostBook | null {
  if (!access(path)) return null;
  return adapt(path.endsWith(".json") ? openLegacyJson(readText(path, 1048576) ?? "")
    : openWorkbook(bytes(path), path));
}
const fresh = !access(json);
if (fresh) {
  check(!access(legacy) && !access(second) && !access(predecessor) && folder.list().length === 0, "empty workspace");
  atomicWrite(json, android);
  atomicWrite(predecessor, old);
  sleep(60);
  atomicWrite(legacy, old);
  atomicWrite(second, android);
  atomicWrite(root + "shop.gnumeric", shop);
  check(workbookSource(json, legacy) === legacy, "newer legacy");
}
check(workbookSource(second, predecessor) === second, "newer JSON");
const engine = {
  open, create: () => adapt(createWorkbook()!), privateName: "workbook.json", legacyName: "workbook.gnumeric"
};
const session = workbookSession(engine, () => false, picker || !fresh ? undefined : {
  importFile: (_, dir, name) => {
    atomicWrite(dir + "/" + name, bytes(root + "shop.gnumeric"));
    return { state: "started", id: 1 };
  },
  exportFile: (_, dir, name) => {
    atomicWrite(exported, bytes(dir + "/" + name));
    return { state: "started", id: 2 };
  },
  cancel: () => ({ state: "cancelled" }),
  poll: id => ({ state: "done", name: id === 1 ? "shop.GNUMERIC" : "exported.gnumeric", text: "" })
});
const guest = connectGuest(session.broker);
function choose(saveAs: boolean, expected: string): void {
  check(guest.pick(saveAs) === "pending" && !session.move(-1), "begin transfer");
  for (let i = 0; i < 800; i++) {
    const status = guest.poll();
    if (status !== "pending") {
      check(status === expected, "picker returned " + status);
      if (saveAs) check(!!staged && !access(staged), "private export removed");
      return;
    }
    sleep(25);
  }
  throw new Error("Picker did not finish");
}
function document(name: string) {
  const active = guest.open();
  if (!active || active.name !== name) throw new Error("Expected " + name);
  return active.document;
}
function verifyShop(count: number): void {
  const doc = document("3-workbook.json");
  for (let n = 2; n <= 4; n++) {
    check(doc.cellText(0, n - 1, 3) === "=B" + n + "*C" + n, "shared formula " + n);
  }
  check(doc.cellText(0, 4, 3).toUpperCase() === "=SUM(D2:D4)", "sum formula");
  const saved = openLegacyJson(readText(slot("3-workbook.json"), 1048576)!);
  check(saved.cellValue(0, 4, 3) === (count === 3 ? 21.45 : 23.95), "saved sum");
  check(saved.cellValue(0, 5, 1) === '=IF(D5>20,"yes","no")', "literal");
  saved.free();
  check(doc.cellText(0, 1, 2) === String(count) && doc.cellText(0, 2, 2) === "5", "counts");
}
// The legacy JSON target cannot represent an array formula. Verify rejection
// through the same import path that allocates and activates a document slot.
function rejectLossyImport(): void {
  const source = slot("array.gnumeric");
  const input = new Uint8Array(encodeUtf8(
    '<Workbook xmlns="http://www.gnumeric.org/v10.dtd"><Sheets><Sheet><Name>Array</Name>' +
    '<Cells><Cell Row="0" Col="0" Rows="2" Cols="1">=1+2</Cell></Cells></Sheet></Sheets></Workbook>'
  ));
  atomicWrite(source, input);
  const book = openWorkbook(bytes(source), source);
  check(!!book.sheetLayout(0, 1024)?.features.length, "array formula recognized");
  book.free();
  const pointer = slot("active.txt");
  const active = bytes(pointer);
  check(!session.importDocument(source), "lossy import refused");
  check(!session.hasNext() && !access(slot("3-workbook.json.tmp")), "no partial import");
  unchanged(source, input);
  unchanged(pointer, active);
  unchanged(second, android);
}
// Two windows can have overlapping pickers in one private folder. Closing one
// must remove only its own staging file, even before a result has been polled.
function overlappingTransfers(saveAs: boolean): void {
  const paths: string[] = [];
  let cancelled = 0;
  function start(dir: string, name: string) {
    paths.push(dir + "/" + name);
    return { state: "started" as const, id: paths.length };
  }
  function windowSession() {
    return workbookSession(engine, () => false, {
      importFile: (_, dir, name) => {
        atomicWrite(dir + "/" + name, shop);
        return start(dir, name);
      },
      exportFile: (_, dir, name) => start(dir, name),
      cancel: id => { cancelled = id; return { state: "cancelled" }; },
      poll: () => ({ state: "cancelled" })
    });
  }
  const first = windowSession();
  const second = windowSession();
  const other = connectGuest(second.broker);
  check(connectGuest(first.broker).pick(saveAs) === "pending" && other.pick(saveAs) === "pending", "overlap");
  check(paths[0] !== paths[1] && access(paths[0]), "separate transfer paths");
  const pending = bytes(paths[1]);
  first.close();
  check(cancelled === 1 && !access(paths[0]), "close pending transfer");
  unchanged(paths[1], pending);
  check(other.poll() === "cancelled" && !access(paths[1]), "cancel pending transfer");
  second.close();
}
function sortDocument(): void {
  check(guest.create(), "new document");
  const doc = document("4-workbook.json");
  check(doc.renameSheet(0, "Entries") && doc.duplicateSheet(0, "Copy") &&
    doc.moveSheet(1, 0) && doc.sheetName(0) === "Copy" && doc.deleteSheet(1) &&
    doc.setSheetTabColor(0, 862362111), "sheet tabs");
  const state = createState(guest.clipboard);
  adoptDocument(state, doc, "4-workbook.json", false);
  for (let i = 0; i < 3; i++) {
    check(doc.setCell(0, i, 0, String(3 - i)) && doc.setCell(0, i, 1, "=A" + (i + 1) + "*2"), "sort inputs");
  }
  const range = doc.copyRange(0, 0, 1, 0, 1);
  if (!range) throw new Error("Copy before sort");
  state.selection.endRow = 2;
  state.selection.endColumn = 1;
  check(sortSelection(state, false), "sort guest rows");
  check(doc.cellDisplay(0, 0, 1) === "2" && doc.cellDisplay(0, 2, 1) === "6", "sorted formulas");
  check(doc.pasteRange(0, 1, 2, range) && doc.cellText(0, 1, 2) === "=B2*2", "clipboard after sort");
  range.release?.();
  check(!doc.pasteRange(0, 0, 0, range), "released range");
  check(doc.save(""), "save sorted document");
  adoptDocument(state, null, "", false);
  check(session.move(-1), "return to third document");
}
if (fresh) {
  const doc = document("workbook.json");
  check(doc.cellDisplay(0, 1, 0) === "246" && doc.setCell(0, 0, 0, "321"), "legacy open and edit");
  doc.evaluate();
  check(mkdir(json + ".tmp") && !doc.save(json), "blocked staging");
  unchanged(json, android);
  unchanged(legacy, old);
  check(rename(json + ".tmp", json + ".blocked") && doc.save(json), "retry save");
  check(session.move(1) && !doc.setCell(0, 0, 0, "stale"), "switch and reject stale document");
  const order = document("2-workbook.json");
  check(order.setCell(0, 1, 2, "4"), "edit Android JSON");
  order.evaluate();
  rejectLossyImport();
  check(order.cellText(0, 1, 2) === "4", "draft retained after refused import");
  check(order.save(second), "save Android JSON");
  if (picker) {
    choose(false, "cancelled");
    check(!session.hasNext() && order.cellText(0, 1, 2) === "4", "cancelled Open");
  }
  choose(false, "ready");
  const imported = document("3-workbook.json");
  check(imported.setCell(0, 2, 2, "5"), "C3 edit");
  imported.evaluate();
  if (picker) {
    choose(true, "cancelled");
    check(!access(exported) && imported.cellText(0, 2, 2) === "5", "cancelled Save As");
  }
  check(imported.save(""), "save import");
  choose(true, "ready");
  sortDocument();
} else {
  check(session.move(1), "reopen sort");
  const sorted = document("4-workbook.json");
  check(sorted.sheetName(0) === "Copy" && sorted.sheetTabColor(0)?.bgRgba === 862362111 &&
    sorted.cellDisplay(0, 1, 2) === "8", "reopened sort and paste");
  check(session.move(-1), "back to import");
  verifyShop(3);
  const doc = document("3-workbook.json");
  check(doc.setCell(0, 1, 2, "4"), "second launch edit");
  doc.evaluate();
  check(doc.save(""), "second save");
}
const copy = openWorkbook(bytes(exported), exported);
check(copy.cellValue(0, 4, 3) === 21.45, "exported total");
copy.free();
check(session.move(-1), "previous");
const order = document("2-workbook.json");
check(order.rowHidden(0, 2) && order.sheetTabColor(1)?.bgRgba === 862362111, "metadata");
// The converter may emit object members in a different order.
function sameJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object" ||
      Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  if (keys.length !== Object.keys(right).length) return false;
  for (const key of keys) {
    if (!sameJson((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key])) return false;
  }
  return true;
}
const expected = parseJson(decodeUtf8(Array.from(android))!).value as {cells: Record<string, {text: string}>}[];
expected[0].cells["16386"].text = "4";
check(sameJson(expected, parseJson(readText(second, 1048576)!).value), "only C2 changed");
const reopened = openLegacyJson(readText(second, 1048576)!);
check(reopened.cellStyle(0, 4, 1)?.format === "$#,##0.00", "styled blank");
check(reopened.cellValue(1, 0, 0) === 45.5, "cross-sheet result");
reopened.free();
check(session.move(-1) && workbookSource(json, legacy) === json, "reopen migrated JSON");
const first = document("workbook.json");
check(first.cellText(0, 1, 0) === "=A1*2" && first.cellDisplay(0, 1, 0) === "642" &&
  first.cellText(0, 2, 0) === "hello", "0.4.7 reopen");
check(session.move(1) && session.move(1), "return to import");
verifyShop(fresh ? 3 : 4);
unchanged(legacy, old);
unchanged(predecessor, old);
unchanged(root + "shop.gnumeric", shop);
folder.close();

// Run the system dialogs from a live frame so Android can deliver results.
// Never select a system file or destination on the device.
const third = slot("3-workbook.json");
const before = bytes(third);
let stage = fresh ? 3 : 0;
if (fresh) {
  session.close();
  overlappingTransfers(false);
  overlappingTransfers(true);
  unchanged(third, before);
}
print(fresh ? "Upgrade saved 642 45.5" : "Upgrade restarted 642 45.5");
function dialogs(): boolean {
  if (stage === 3) return false;
  const doc = document("3-workbook.json");
  if (stage === 0) {
    check(doc.setCell(0, 1, 2, "6"), "unsaved edit");
    doc.evaluate();
  } else {
    const status = guest.poll();
    if (status === "pending") return false;
    check(status === "cancelled" && doc.cellText(0, 1, 2) === "6", "cancel retained draft");
    unchanged(third, before);
    if (stage === 2) {
      check(!!staged && !access(staged), "cancel removed private draft export");
      stage = 3;
      session.close();
      print("Both native dialogs cancelled with draft intact");
      return true;
    }
  }
  print(stage === 0 ? "Checking native Open" : "Checking native Save As");
  check(guest.pick(stage === 1) === "pending" && !session.move(-1), "native picker started");
  stage++;
  return true;
}
export default <window title="Workbook upgrade test" w={360} h={160}>
  <main onFrame={dialogs}>Workbook upgrade test</main>
</window>;
