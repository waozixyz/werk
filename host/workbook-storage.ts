import { atomicWrite, readRegular, readText, snapshot } from "ziran/process/process";
import { openWorkbook, type Workbook } from "ziran/spreadsheet/workbook";
import { openLegacyJson } from "../../../kryon/workbook/src/candidate/legacy";

export const documentLimit = 16 * 1024 * 1024;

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

export function openDocument(path: string): Workbook | null {
  try {
    if (path.toLowerCase().endsWith(".json")) {
      const text = readText(path, documentLimit);
      return typeof text === "string" ? openLegacyJson(text) : null;
    }
    const bytes = readRegular(path, documentLimit);
    return bytes ? openWorkbook(bytes, path) : null;
  } catch {
    // Malformed files and provider failures must not replace the current slot.
    return null;
  }
}

export function saveDocument(book: Workbook, path: string): boolean {
  try {
    if (book.importOmissions().length) return false;
    const bytes = book.fileBytes(path);
    if (!bytes || !bytes.length || bytes.length > documentLimit) return false;
    atomicWrite(path, bytes, documentLimit);
    return true;
  } catch {
    return false;
  }
}
