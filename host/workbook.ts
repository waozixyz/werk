import { parseJson } from "ziran";
import type { Resource } from "ziran";
import { hasText, read, write } from "ziran/clipboard/clipboard";
import { createWorkbook, openWorkbook } from "ziran/gnumeric/workbook";
import type { Clipboard, Snapshot, Workbook } from "ziran/gnumeric/workbook";
import { isObject } from "ziran/json/json";
import { privateDocumentPath } from "ziran/private-storage/scope";
import { access } from "ziran/process/process";
import { dataTree } from "./data";
import type { DocumentSession } from "./workspace";

const name = "workbook.gnumeric";
const failed = JSON.stringify({ ok: false });

function result(value: unknown): string {
  return JSON.stringify({ ok: true, value });
}

const signatures: Record<string, string | undefined> = {
  free: "",
  save: "",
  isOds: "",
  revision: "",
  sheetCount: "",
  cellCount: "",
  evaluate: "",
  snapshot: "",
  csvText: "",
  addSheet: "s",
  sheetName: "n",
  sheetVisible: "n",
  rows: "n",
  columns: "n",
  evaluateChanged: "n",
  sheetTabColor: "n",
  chartCount: "n",
  releaseChart: "n",
  restore: "n",
  releaseSnapshot: "n",
  setSheetVisible: "nb",
  rowHidden: "nn",
  colHidden: "nn",
  colWidth: "nn",
  rowHeight: "nn",
  chartBounds: "nn",
  cellText: "nnn",
  cellDisplay: "nnn",
  cellMerge: "nnn",
  cellStyle: "nnn",
  colDistancePts: "nnn",
  rowDistancePts: "nnn",
  setCell: "nnns",
  setRowsHidden: "nnnb",
  pasteRange: "nnnn",
  chartPng: "nnnn",
  editStructure: "nnnbb",
  copyRange: "nnnnn",
  formatRange: "nnnnnn",
  styleRange: "nnnnnnnb"
};

function validArgs(op: string, args: unknown[]): boolean {
  const signature = signatures[op];
  if (typeof signature !== "string" || args.length !== signature.length) {
    return false;
  }
  for (let index = 0; index < args.length; index++) {
    const value = args[index];
    const kind = signature.charAt(index);
    if (
      kind === "n" &&
      (typeof value !== "number" ||
        value < -2147483648 ||
        value > 4294967295 ||
        value !== Math.floor(value))
    ) {
      return false;
    }
    if (kind === "s" && typeof value !== "string") {
      return false;
    }
    if (kind === "b" && typeof value !== "boolean") {
      return false;
    }
  }
  return true;
}

export function workbookSession(
  grant: (token: number, image: Resource | undefined) => boolean
): DocumentSession {
  const folders = ["apps", "workbook", "documents"];
  const path = privateDocumentPath(dataTree, folders, name);
  let workbook: Workbook | null =
    path === undefined ? null : access(path) ? openWorkbook(path) : createWorkbook();
  let id = 1;
  let nextSnapshot = 1;
  let snapshots: ({ token: number; snapshot: Snapshot } | undefined)[] = [];
  let nextRange = 0;
  let range: Clipboard | null = null;
  let chartTokens: boolean[] = [];

  function close() {
    if (workbook !== null) {
      workbook.free();
    }
    workbook = null;
    snapshots = [];
    range = null;
    for (let token = 0; token < chartTokens.length; token++) {
      if (chartTokens[token]) {
        grant(token, undefined);
      }
    }
    chartTokens = [];
  }

  function importDocument(selected: string): boolean {
    const target = privateDocumentPath(dataTree, folders, name);
    if (target === undefined) {
      return false;
    }
    const imported = openWorkbook(selected);
    if (!imported) {
      return false;
    }
    if (!imported.save(target, true)) {
      imported.free();
      return false;
    }
    close();
    workbook = imported;
    id++;
    return true;
  }

  function remember(snapshot: Snapshot | null): string {
    if (snapshot === null) {
      return failed;
    }
    let slot = 0;
    while (slot < snapshots.length && snapshots[slot] !== undefined) {
      slot++;
    }
    if (slot >= 128) {
      return failed;
    }
    const token = nextSnapshot++;
    if (slot === snapshots.length) {
      snapshots.push({ token, snapshot });
    } else {
      snapshots[slot] = { token, snapshot };
    }
    return result({ token, cells: snapshot.cells() });
  }

  function snapshotAction(book: Workbook, token: number, release: boolean): string {
    for (let index = 0; index < snapshots.length; index++) {
      const entry = snapshots[index];
      if (entry !== undefined && entry.token === token) {
        if (release) {
          snapshots[index] = undefined;
          return result(true);
        }
        return result(book.restore(entry.snapshot));
      }
    }
    return failed;
  }

  function call(op: string, book: Workbook, args: unknown[]): string {
    const a = args[0] as number;
    const b = args[1] as number;
    const c = args[2] as number;
    const d = args[3] as number;
    const e = args[4] as number;
    if (op === "free") {
      close();
      return result(true);
    }
    if (op === "save") {
      const target = privateDocumentPath(dataTree, folders, name);
      return result(target !== undefined && book.save(target, true));
    }
    if (op === "isOds") {
      return result(book.isOds());
    }
    if (op === "revision") {
      return result(book.revision());
    }
    if (op === "sheetCount") {
      return result(book.sheetCount());
    }
    if (op === "cellCount") {
      return result(book.cellCount());
    }
    if (op === "sheetName") {
      return result(book.sheetName(a));
    }
    if (op === "sheetVisible") {
      return result(book.sheetVisible(a));
    }
    if (op === "setSheetVisible") {
      return result(book.setSheetVisible(a, args[1] as boolean));
    }
    if (op === "addSheet") {
      return result(book.addSheet(args[0] as string));
    }
    if (op === "rows") {
      return result(book.rows(a));
    }
    if (op === "columns") {
      return result(book.columns(a));
    }
    if (op === "cellText") {
      return result(book.cellText(a, b, c));
    }
    if (op === "cellDisplay") {
      return result(book.cellDisplay(a, b, c));
    }
    if (op === "setCell") {
      return result(book.setCell(a, b, c, args[3] as string));
    }
    if (op === "evaluate") {
      book.evaluate();
      return result(true);
    }
    if (op === "evaluateChanged") {
      book.evaluateChanged(a);
      return result(true);
    }
    if (op === "editStructure") {
      return result(
        book.editStructure(a, b, c, args[3] as boolean, args[4] as boolean)
      );
    }
    if (op === "rowHidden") {
      return result(book.rowHidden(a, b));
    }
    if (op === "colHidden") {
      return result(book.colHidden(a, b));
    }
    if (op === "setRowsHidden") {
      return result(book.setRowsHidden(a, b, c, args[3] as boolean));
    }
    if (op === "colWidth") {
      return result(book.colWidth(a, b));
    }
    if (op === "rowHeight") {
      return result(book.rowHeight(a, b));
    }
    if (op === "colDistancePts") {
      return result(book.colDistancePts(a, b, c));
    }
    if (op === "rowDistancePts") {
      return result(book.rowDistancePts(a, b, c));
    }
    if (op === "cellMerge") {
      return result(book.cellMerge(a, b, c));
    }
    if (op === "cellStyle") {
      return result(book.cellStyle(a, b, c));
    }
    if (op === "styleRange") {
      return result(
        book.styleRange(
          a,
          b,
          c,
          d,
          e,
          args[5] as number,
          args[6] as number,
          args[7] as boolean
        )
      );
    }
    if (op === "formatRange") {
      return result(book.formatRange(a, b, c, d, e, args[5] as number));
    }
    if (op === "sheetTabColor") {
      return result(book.sheetTabColor(a));
    }
    if (op === "chartCount") {
      return result(book.chartCount(a));
    }
    if (op === "chartBounds") {
      return result(book.chartBounds(a, b));
    }
    if (op === "chartPng") {
      const image = book.chartPng(a, b, c, d);
      if (!image) {
        return failed;
      }
      let token = 0;
      while (token < chartTokens.length && chartTokens[token]) {
        token++;
      }
      if (token >= 128 || !grant(token, image)) {
        return failed;
      }
      chartTokens[token] = true;
      return result({ __ziranImage: token, mime: image.mime });
    }
    if (op === "releaseChart") {
      if (a < 0 || a >= chartTokens.length || !chartTokens[a]) {
        return failed;
      }
      chartTokens[a] = false;
      return result(grant(a, undefined));
    }
    if (op === "copyRange") {
      range = book.copyRange(a, b, c, d, e);
      return range
        ? result({ token: ++nextRange, rows: range.rows(), columns: range.columns() })
        : failed;
    }
    if (op === "pasteRange") {
      return result(
        range !== null && d === nextRange && book.pasteRange(a, b, c, range)
      );
    }
    if (op === "snapshot") {
      return remember(book.snapshot());
    }
    if (op === "restore") {
      return snapshotAction(book, a, false);
    }
    if (op === "releaseSnapshot") {
      return snapshotAction(book, a, true);
    }
    if (op === "csvText") {
      return result(book.csvText());
    }
    return failed;
  }

  function broker(service: string, raw: string): string | undefined {
    if (service !== "workbook-document" || raw.length > 65536) {
      return undefined;
    }
    const parsed = parseJson(raw);
    if (!parsed.ok || !isObject(parsed.value)) {
      return failed;
    }
    const request = parsed.value;
    const op = request.op;
    const args = request.args;
    if (typeof op !== "string" || !Array.isArray(args)) {
      return failed;
    }
    if (op === "document") {
      return workbook ? result({ id, name }) : failed;
    }
    if (op === "clipboardRead") {
      return result(read());
    }
    if (op === "clipboardWrite") {
      return result(typeof args[0] === "string" && write(args[0]));
    }
    if (op === "clipboardHasText") {
      return result(hasText());
    }
    return workbook && request.id === id && validArgs(op, args)
      ? call(op, workbook, args)
      : failed;
  }

  return { broker, importDocument, close };
}
