// Exercise the actual host storage functions in an isolated test library.
import { parseJson, print } from "ziran";
import { fileLibrary } from "ziran/files/workspace";
import { access, atomicWrite, mkdir, readRegular, readText, rename, sleep } from "ziran/process/process";
import { createWorkbook, openWorkbook, type Workbook } from "ziran/spreadsheet/workbook";
import { saveWorkbookJson, workbookSource } from "../../host/workbook-storage";
import { old, shop, android } from "./build/fixtures";

type Cell = { row: number; column: number; text: string; style?: { format: number } };
type Sheet = { name: string; visible: boolean; cells: Record<string, Cell>;
  hidden: Record<string, boolean>; tabColor?: { bgRgba: number } };
function check(ok: boolean, label: string): void {
  if (!ok) throw new Error("Upgrade failed at " + label);
}
const folder = fileLibrary("werkzeug-upgrade-test");
const root = folder.root() + "/";
const legacy = root + "workbook.gnumeric";
const json = root + "workbook.json";
const gzip = root + "linux.gnumeric";
const edited = root + "edited.gnumeric";
const current = root + "android.json";
function bytes(path: string): Uint8Array {
  const data = readRegular(path, 65536);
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
function sheets(path: string): Sheet[] {
  const parsed = parseJson(readText(path, 65536) ?? "");
  if (!parsed.ok || !Array.isArray(parsed.value)) throw new Error("Invalid sheets");
  return parsed.value as Sheet[];
}
// Only the synthetic fixtures use this importer. Retain the input records so a
// text edit leaves sparse styles, hidden rows, and formula spelling intact.
function decode(input: Sheet[]): Workbook {
  const book = createWorkbook()!;
  for (let i = 0; i < input.length; i++) {
    const name = input[i].name;
    if (i) check(book.addSheet(name), "add sheet");
    else if (book.sheetName(0) !== name) check(book.renameSheet(0, name), "rename");
  }
  for (let i = 0; i < input.length; i++) {
    const sheet = input[i];
    if (!sheet.visible) check(book.setSheetVisible(i, false), "visibility");
    if (sheet.tabColor) check(book.setSheetTabColor(i, sheet.tabColor.bgRgba), "tab");
    for (const row of Object.keys(sheet.hidden)) {
      if (sheet.hidden[row]) check(book.setRowsHidden(i, Number(row), Number(row), true), "hidden");
    }
    for (const key of Object.keys(sheet.cells)) {
      const cell = sheet.cells[key];
      const r = cell.row, c = cell.column;
      if (cell.text) check(book.setCell(i, r, c, cell.text), "cell " + key);
      if (cell.style && cell.style.format !== 520) {
        check(book.formatRange(i, r, c, r, c, cell.style.format), "style");
      }
    }
  }
  book.evaluate();
  return book;
}
function products(book: Workbook, count: number): void {
  for (let n = 2; n <= 4; n++) {
    check(book.cellText(0, n - 1, 3) === "=B" + n + "*C" + n, "shared formula " + n);
  }
  check(book.cellText(0, 4, 3).toUpperCase() === "=SUM(D2:D4)", "sum formula");
  check(book.cellValue(0, 1, 2) === count && book.cellValue(0, 2, 2) === 5, "counts");
  check(book.cellValue(0, 5, 1) === '=IF(D5>20,"yes","no")', "literal");
}
function saveShop(book: Workbook): void {
  const data = book.fileBytes(edited);
  if (!data) throw new Error("Cannot encode edited shop");
  atomicWrite(edited, data);
  book.free();
}
function first(): void {
  check(folder.list().length === 0, "unexpected existing data");
  atomicWrite(json, android);
  sleep(50);
  atomicWrite(legacy, old);
  check(workbookSource(json, legacy) === legacy, "newer legacy");
  const original = openWorkbook(bytes(legacy), legacy);
  check(original.cellValue(0, 1, 0) === 246 && original.setCell(0, 0, 0, "321"), "0.4.7 edit");
  original.evaluate();
  const cells: Record<string, Cell> = {};
  for (let r = 0; r < original.rows(0); r++) {
    cells[String(r * 16384)] = { row: r, column: 0, text: original.cellText(0, r, 0) };
  }
  const migrated = [{ name: original.sheetName(0), visible: true, cells, hidden: {} }];
  original.free();
  check(mkdir(json + ".tmp"), "block staging");
  check(!saveWorkbookJson(json, migrated), "reject failed write");
  unchanged(json, android);
  unchanged(legacy, old);
  check(rename(json + ".tmp", root + "blocked"), "unblock staging");
  check(saveWorkbookJson(json, migrated), "retry");
  check(workbookSource(json, legacy) === json, "newer JSON");
  atomicWrite(gzip, shop);
  const linux = openWorkbook(bytes(gzip), gzip);
  check(linux.setCell(0, 2, 2, "5"), "C3 edit");
  saveShop(linux);
  atomicWrite(current, android);
  const input = sheets(current);
  const book = decode(input);
  check(book.setCell(0, 1, 2, "4"), "JSON edit");
  book.evaluate();
  input[0].cells["16386"].text = book.cellText(0, 1, 2);
  check(saveWorkbookJson(current, input), "save Android");
  book.free();
}
function verify(count: number): void {
  unchanged(legacy, old);
  unchanged(gzip, shop);
  check(workbookSource(json, legacy) === json, "restart source");
  const migrated = decode(sheets(json));
  check(migrated.cellValue(0, 0, 0) === 321 && migrated.cellValue(0, 1, 0) === 642 &&
    migrated.cellText(0, 1, 0) === "=A1*2" && migrated.cellText(0, 2, 0) === "hello", "0.4.7 reopen");
  migrated.free();
  const linux = openWorkbook(bytes(edited), edited);
  products(linux, count);
  linux.free();
  const input = sheets(current);
  const book = decode(input);
  check(book.cellValue(1, 0, 0) === 45.5, "cross-sheet result");
  check(book.rowHidden(0, 2) && book.sheetTabColor(1)?.bgRgba === 862362111, "metadata");
  check(book.cellStyle(0, 4, 1)?.format === "$#,##0.00", "styled blank");
  book.free();
  const expected = sheets(root + "reference.json");
  expected[0].cells["16386"].text = "4";
  check(JSON.stringify(expected) === JSON.stringify(input), "only C2 changed");
}
const fresh = !access(json);
if (fresh) {
  first();
  atomicWrite(root + "reference.json", android);
  verify(3);
} else {
  verify(3);
  const linux = openWorkbook(bytes(edited), edited);
  check(linux.setCell(0, 1, 2, "4"), "C2 edit");
  saveShop(linux);
  verify(4);
}
print(fresh ? "Upgrade saved 642 45.5" : "Upgrade restarted 642 45.5");
folder.close();
export default <window title="Workbook upgrade test" w={360} h={160}><div>Workbook upgrade checks passed</div></window>;
