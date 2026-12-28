// Synthetic files only. Exercise the guest protocol and the real document slots
// with native cancellation on both platforms and private file transfers on Moto.
import { print } from "ziran";
import { encodeUtf8 } from "ziran/text/utf8";
import { fileLibrary } from "ziran/files/workspace";
import { privateDocumentPath } from "ziran/private-storage/scope";
import { access, atomicWrite, env, mkdir, readRegular, rename, sleep } from "ziran/process/process";
import { openWorkbook } from "ziran/spreadsheet/workbook";
import { sortSelection } from "../../../../kryon/workbook/src/actions";
import { createState } from "../../../../kryon/workbook/src/state";
import { adoptDocument } from "../../../../kryon/workbook/src/document";
import { connectGuest } from "../../../../kryon/workbook/tests/candidate/guest";
import { dataTree } from "../../host/data";
import { workbookSession } from "../../host/workbook";
import { workbookSource } from "../../host/workbook-storage";
import { old, shop, android, extended, waterfall, customIcons, histogram, sunburst, regionMap } from "./build/fixtures";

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
function checkOriginals(): void {
  unchanged(json, android);
  unchanged(legacy, old);
  unchanged(second, android);
  unchanged(predecessor, old);
}
const migrated = slot("document.gnumeric");
const converted = slot("2-document.gnumeric");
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
const session = workbookSession("document.gnumeric", picker || !fresh ? undefined : {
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
  const doc = document("3-document.gnumeric");
  for (let n = 2; n <= 4; n++) {
    check(doc.cellText(0, n - 1, 3) === "=B" + n + "*C" + n, "shared formula " + n);
  }
  check(doc.cellText(0, 4, 3).toUpperCase() === "=SUM(D2:D4)", "sum formula");
  const saved = openWorkbook(bytes(slot("3-document.gnumeric")), "shop.gnumeric");
  check(saved.cellValue(0, 4, 3) === (count === 3 ? 21.45 : 23.95), "saved sum");
  check(saved.cellValue(0, 5, 1) === '=IF(D5>20,"yes","no")', "literal");
  saved.free();
  check(doc.cellText(0, 1, 2) === String(count) && doc.cellText(0, 2, 2) === "5", "counts");
}
// A cached result from an unsupported formula cannot be represented safely.
// Refuse it before allocating or activating a document slot.
function rejectLossyImport(): void {
  const source = slot("array.gnumeric");
  const input = new Uint8Array(encodeUtf8(
    '<Workbook xmlns="http://www.gnumeric.org/v10.dtd"><Sheets><Sheet><Name>Array</Name>' +
    '<Cells><Cell Row="0" Col="0" Rows="2" Cols="1" Result="40:42" ResultInputs="0000000000000000">=DDE("a","b","c")</Cell></Cells></Sheet></Sheets></Workbook>'
  ));
  atomicWrite(source, input);
  const book = openWorkbook(bytes(source), source);
  check(!!book.sheetLayout(0, 1024)?.features.length, "array formula recognized");
  check(book.fileBytes(source) === null, "unsafe export refused");
  book.free();
  rejectImport(source, input);
  const excel = slot("extended.xlsx");
  atomicWrite(excel, extended);
  const rules = openWorkbook(bytes(excel), excel);
  check(rules.importOmissions().includes("conditionalFormatting"), "wrapped Excel rule recognized");
  check(rules.cellStyle(0, 2, 0)?.iconIndex === 1, "wrapped half-star rating");
  rules.free();
  rejectImport(excel, extended);
  const path = slot("waterfall.xlsx");
  atomicWrite(path, waterfall);
  const cached = openWorkbook(bytes(path), path);
  const plot = cached.chart(0, 0)?.plots[0];
  check(plot?.kind === "waterfall" && plot.series[0].points[0].index === 3 &&
    plot.series[0].values[2] === -2, "cached waterfall subtotal");
  check(cached.fileBytes(path) === null, "unsupported chart export refused");
  cached.free();
  rejectImport(path, waterfall);
  for (const input of [customIcons, histogram, sunburst, regionMap]) {
    const source = slot("extension.xlsx");
    atomicWrite(source, input);
    const book = openWorkbook(bytes(source), source);
    if (input === customIcons) {
      check(book.cellStyle(0, 0, 0)?.iconSet === "5Boxes" && book.cellStyle(0, 2, 0)?.hideValue === true,
        "custom rating icons");
    } else {
      const chart = book.chart(0, 0)?.plots[0];
      if (input === regionMap) check(chart?.kind === "regionMap" && !!chart.geography, "offline region map");
      else check(input === histogram ? chart?.underflow === 0 && chart.overflow === 5 :
        chart?.kind === "sunburst" && chart.series[0].labels.length === 6, "extended chart data");
    }
    book.free();
    rejectImport(source, input);
  }
  print("Lossy array and extended Excel imports refused");
}
function rejectImport(source: string, input: Uint8Array): void {
  const pointer = slot("active.txt");
  const active = bytes(pointer);
  check(!session.importDocument(source), "lossy import refused");
  check(!session.hasNext() && !access(slot("3-document.gnumeric")), "no partial import");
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
    return workbookSession("document.gnumeric", {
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
  const doc = document("4-document.gnumeric");
  check(doc.renameSheet(0, "Entries") && doc.duplicateSheet(0, "Copy") &&
    doc.moveSheet(1, 0) && doc.sheetName(0) === "Copy" && doc.deleteSheet(1) &&
    doc.setSheetTabColor(0, 862362111), "sheet tabs");
  const state = createState(guest.clipboard);
  adoptDocument(state, doc, "4-document.gnumeric", false);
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
  const doc = document("document.gnumeric");
  check(doc.cellDisplay(0, 1, 0) === "246" && doc.setCell(0, 0, 0, "321"), "legacy open and edit");
  doc.evaluate();
  checkOriginals();
  check(mkdir(migrated) && !doc.save(migrated), "blocked destination");
  checkOriginals();
  check(rename(migrated, migrated + ".blocked") && doc.save(migrated), "retry save");
  checkOriginals();
  check(session.move(1) && !doc.setCell(0, 0, 0, "stale"), "switch and reject stale document");
  const order = document("2-document.gnumeric");
  check(order.setCell(0, 1, 2, "4"), "edit Android JSON");
  order.evaluate();
  rejectLossyImport();
  check(order.cellText(0, 1, 2) === "4", "draft retained after refused import");
  checkOriginals();
  check(mkdir(converted) && !order.save(converted), "blocked JSON conversion");
  checkOriginals();
  check(order.cellText(0, 1, 2) === "4", "draft retained after failed JSON conversion");
  check(rename(converted, converted + ".blocked") && order.save(converted), "retry JSON conversion");
  checkOriginals();
  if (picker) {
    choose(false, "cancelled");
    check(!session.hasNext() && order.cellText(0, 1, 2) === "4", "cancelled Open");
  }
  choose(false, "ready");
  const imported = document("3-document.gnumeric");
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
  const sorted = document("4-document.gnumeric");
  check(sorted.sheetName(0) === "Copy" && sorted.sheetTabColor(0)?.bgRgba === 862362111 &&
    sorted.cellDisplay(0, 1, 2) === "8", "reopened sort and paste");
  check(session.move(-1), "back to import");
  verifyShop(3);
  const doc = document("3-document.gnumeric");
  check(doc.setCell(0, 1, 2, "4"), "second launch edit");
  doc.evaluate();
  check(doc.save(""), "second save");
}
const copy = openWorkbook(bytes(exported), exported);
check(copy.cellValue(0, 4, 3) === 21.45, "exported total");
copy.free();
check(session.move(-1), "previous");
const order = document("2-document.gnumeric");
check(order.rowHidden(0, 2) && order.sheetTabColor(1)?.bgRgba === 862362111, "metadata");
const reopened = openWorkbook(bytes(converted), converted);
check(reopened.cellText(0, 1, 2) === "4", "converted edit");
check(reopened.cellStyle(0, 4, 1)?.format === "$#,##0.00", "styled blank");
check(reopened.cellValue(1, 0, 0) === 45.5, "cross-sheet result");
reopened.free();
check(session.move(-1) && access(migrated), "reopen migrated file");
const first = document("document.gnumeric");
check(first.cellText(0, 1, 0) === "=A1*2" && first.cellDisplay(0, 1, 0) === "642" &&
  first.cellText(0, 2, 0) === "hello", "0.4.7 reopen");
check(session.move(1) && session.move(1), "return to import");
verifyShop(fresh ? 3 : 4);
checkOriginals();
unchanged(root + "shop.gnumeric", shop);
folder.close();

// Run the system dialogs from a live frame so Android can deliver results.
// Never select a system file or destination on the device.
const third = slot("3-document.gnumeric");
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
  const doc = document("3-document.gnumeric");
  if (stage === 0) {
    check(doc.setCell(0, 1, 2, "6"), "unsaved edit");
    doc.evaluate();
  } else {
    const status = guest.poll();
    if (status === "pending") return false;
    check(status === "cancelled" && doc.cellText(0, 1, 2) === "6", "cancel retained draft");
    unchanged(third, before);
    if (stage === 2) {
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
