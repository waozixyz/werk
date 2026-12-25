// From Werkzeug, use a fresh temporary directory for the binary and data.
// ../../ziran/ziran build tests/workbook-upgrade.ts --target native -o "$d/upgrade"
// WERK_DATA="$d" SAMPLES="$HOME/plans/reference/workbook-engine/samples" "$d/upgrade"
import { parseJson, print } from "ziran";
import {
  access,
  atomicWrite,
  env,
  mkdir,
  readRegular,
  readText,
  rename,
  sleep,
  temporaryDirectory
} from "ziran/process/process";
import { workbookSource, saveWorkbookJson } from "../host/workbook-storage";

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
const text = readText(samples + "/android-workbook.json", 65536);
if (!text) throw new Error("Missing Android fixture");
const parsed = parseJson(text);
if (!parsed.ok || !Array.isArray(parsed.value)) throw new Error("Invalid sheets");
const sheets = parsed.value;
check(mkdir(json + ".tmp"), "obstruct staging path");
check(!saveWorkbookJson(json, sheets) && !access(json), "failed first save");
unchanged(legacy, original);
check(rename(json + ".tmp", dir + "/blocked"), "clear obstruction");
check(mkdir(json), "obstruct final rename");
check(!saveWorkbookJson(json, sheets) && !access(json + ".tmp"), "rename failed cleanly");
unchanged(legacy, original);
check(rename(json, dir + "/blocked-rename"), "clear rename obstruction");
sleep(30);
check(saveWorkbookJson(json, sheets), "save JSON");
check(workbookSource(json, legacy) === json, "newer JSON");
check(readText(json, 65536) === JSON.stringify(sheets), "saved sheets");
unchanged(legacy, original);

const second = dir + "/2-workbook.json";
const olderFormat = dir + "/2-workbook.gnumeric";
atomicWrite(second, android);
check(workbookSource(second, olderFormat) === second, "JSON only");
sleep(30);
atomicWrite(olderFormat, original);
check(workbookSource(second, olderFormat) === olderFormat, "newer legacy");
check(mkdir(second + ".tmp"), "obstruct replacement");
check(!saveWorkbookJson(second, []), "failed replacement");
unchanged(second, android);
unchanged(olderFormat, original);
check(workbookSource(second, olderFormat) === olderFormat, "reopen after failure");
print("Workbook upgrade checks passed");
