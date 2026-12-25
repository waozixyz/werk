import { rename, snapshot, unlink, writeNewText } from "ziran/process/process";

// Snapshot times are signed decimal nanoseconds, beyond exact JS number range.
function newer(a: string, b: string): boolean {
  const negative = a.startsWith("-");
  if (negative !== b.startsWith("-")) return !negative;
  if (a.length !== b.length) return negative ? a.length < b.length : a.length > b.length;
  return negative ? a < b : a > b;
}

// Only the read path changes. JSON wins ties, including coarse timestamps
// after a successful save. Never rename or remove the predecessor.
export function workbookSource(target: string, legacy: string): string {
  const original = snapshot(legacy);
  if (original === null) return target;
  const current = snapshot(target);
  return current === null || newer(original.modified, current.modified) ? legacy : target;
}

export function saveWorkbookJson(path: string, sheets: unknown[]): boolean {
  const temporary = path + ".tmp";
  unlink(temporary);
  if (!writeNewText(temporary, JSON.stringify(sheets))) {
    return false;
  }
  if (rename(temporary, path)) {
    return true;
  }
  unlink(temporary);
  return false;
}
