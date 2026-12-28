// From Werkzeug, use a fresh temporary directory for the binary and data.
// ../../ziran/ziran/ziran build tests/workbook-upgrade.ts --target native -o "$d/upgrade"
// WERK_DATA="$d" SAMPLES="${XDG_DATA_HOME:-$HOME/.local/share}/harmony/plan-reference/reference/workbook-engine/samples" "$d/upgrade"
import { print } from "ziran";
import {
  access,
  atomicWrite,
  env,
  mkdir,
  readRegular,
  rename,
  sleep,
  temporaryDirectory
} from "ziran/process/process";
import { openDocument, saveDocument, workbookSource } from "../host/workbook-storage";

function check(ok: boolean, label: string): void {
  if (!ok) throw new Error(label);
}

function bytes(path: string): Uint8Array {
  const data = readRegular(path, 65536);
  if (data === null) throw new Error(path);
  return data;
}

function unchanged(path: string, expected: Uint8Array): void {
  const data = bytes(path);
  check(data.length === expected.length, path + " length changed");
  for (let i = 0; i < data.length; i++) {
    check(data[i] === expected[i], path + " content changed");
  }
}

const samples = env("SAMPLES");
const root = env("WERK_DATA");
if (!samples || !root) throw new Error("Set SAMPLES and WERK_DATA");
const dir = temporaryDirectory(root, "workbook-");
const legacy = dir + "/workbook.gnumeric";
const json = dir + "/workbook.json";
const original = bytes(samples + "/werkzeug-0.4.7-workbook.gnumeric");
const android = bytes(samples + "/android-workbook.json");
check(workbookSource(json, legacy) === json, "empty slot");
atomicWrite(legacy, original);
check(workbookSource(json, legacy) === legacy, "legacy only");
const migrated = dir + "/document.gnumeric";
const book = openDocument(legacy);
if (!book) throw new Error("Missing legacy workbook");
check(book.setCell(0, 0, 0, "321"), "edit original");
book.evaluate();
check(mkdir(migrated), "obstruct final rename");
check(!saveDocument(book, migrated), "rename failed cleanly");
unchanged(legacy, original);
check(rename(migrated, dir + "/blocked"), "clear obstruction");
check(saveDocument(book, migrated), "retry save");
book.free();
const saved = openDocument(migrated);
if (!saved) throw new Error("Cannot read migrated file");
check(saved.cellDisplay(0, 1, 0) === "642", "reopen after failed save");
saved.free();
sleep(30);
atomicWrite(json, android);
check(workbookSource(json, legacy) === json, "newer JSON");
const converted = openDocument(json);
if (!converted) throw new Error("Missing Android fixture");
check(converted.setCell(0, 1, 2, "4"), "edit JSON");
converted.evaluate();
check(saveDocument(converted, migrated), "save edited workbook");
converted.free();
const updated = openDocument(migrated);
if (!updated) throw new Error("Missing saved workbook");
check(updated.cellValue(1, 0, 0) === 45.5, "cross-sheet calculation");
updated.free();
unchanged(legacy, original);
unchanged(json, android);
const before = bytes(migrated);
const bad = dir + "/bad.gnumeric";
atomicWrite(bad, new Uint8Array([31, 139, 8, 0]));
check(openDocument(bad) === null, "damaged input refused");
unchanged(migrated, before);

const second = dir + "/2-workbook.json";
const olderFormat = dir + "/2-workbook.gnumeric";
atomicWrite(second, android);
check(workbookSource(second, olderFormat) === second, "JSON only");
sleep(30);
atomicWrite(olderFormat, original);
check(workbookSource(second, olderFormat) === olderFormat, "newer legacy");
unchanged(second, android);
unchanged(olderFormat, original);
print("Workbook upgrade checks passed");
