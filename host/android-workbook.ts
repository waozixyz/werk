import { native, parseJson, service } from "ziran";
import { format, parse } from "ziran/csv/csv";
import { numberText } from "ziran/formula/number";
import { columnName, findReference, relocate } from "ziran/formula/reference";
import { createDocument } from "ziran/gnumeric/document";
import type { Workbook } from "ziran/gnumeric/workbook";
import { readText, rename, unlink, writeNewText } from "ziran/process/process";
import type { StartDocumentSession } from "./workspace";
import { workbookSession } from "./workbook";

const files = service("workbook-files");
const calculate = native("gnumeric.calculate");
const limit = 16777216;

function save(path: string, sheets: unknown[]): boolean {
  if (path.endsWith(".gnumeric")) {
    return files(JSON.stringify({ op: "export", path, sheets })) === "ok";
  }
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

function formatNumber(
  value: number,
  look: { format: number; digits?: number }
): string {
  return (
    files(
      JSON.stringify({ op: "format", value, format: look.format, digits: look.digits })
    ) ?? "#####"
  );
}

function book(sheets: unknown[]): Workbook {
  return createDocument(sheets, {
    calculate,
    numberText,
    formatNumber,
    format,
    save,
    columnName,
    findReference,
    relocate
  }) as Workbook;
}

function open(path: string): Workbook | null {
  if (path.toLowerCase().endsWith(".csv")) {
    const source = readText(path, limit);
    if (typeof source !== "string") {
      return null;
    }
    const rows = parse(source, ",");
    const result = book([]);
    for (let row = 0; row < rows.length; row++) {
      for (let column = 0; column < rows[row].length; column++) {
        if (
          rows[row][column] !== "" &&
          !result.setCell(0, row, column, rows[row][column])
        ) {
          result.free();
          return null;
        }
      }
    }
    result.evaluate();
    return result;
  }
  const source = path.endsWith(".json")
    ? readText(path, limit)
    : files(JSON.stringify({ op: "import", path }));
  if (typeof source !== "string") {
    return null;
  }
  const parsed = parseJson(source);
  return parsed.ok && Array.isArray(parsed.value) && parsed.value.length > 0
    ? book(parsed.value)
    : null;
}

export const androidWorkbook: StartDocumentSession = (grant) =>
  workbookSession(
    { open, create: () => book([]), privateName: "workbook.json" },
    grant
  );
