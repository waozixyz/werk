import { parseJson, randomId } from "ziran";
import type { Resource } from "ziran";
import { hasText, read, write } from "ziran/clipboard/clipboard";

import type { Clipboard, Snapshot, Workbook as EngineBook } from "ziran/gnumeric/workbook";
import { isObject } from "ziran/json/json";
import { cancel, exportFile, importFile, poll as pollTransfer } from "ziran/files/transfer";
import { privateDocumentPath } from "ziran/private-storage/scope";
import { access, readText, rename, unlink, writeNewText } from "ziran/process/process";
import { equalIgnoringCase } from "ziran/text/ascii";
import { dataTree } from "./data";
import { workbookSource } from "./workbook-storage";

// Host I/O and image resources are supplied by the platform adapter.
export interface Workbook extends EngineBook {
  save: (path: string, privateSave?: boolean) => boolean;
  isOds: () => boolean;
  chartBounds: (sheet: number, chart: number) => {
    leftPts: number; topPts: number; rightPts: number; bottomPts: number;
  } | null;
  chartPng: (sheet: number, chart: number, width: number, height: number) => Resource | null;
}

export interface WorkbookEngine {
  open: (path: string) => Workbook | null;
  create: () => Workbook | null;
  privateName: string;
  legacyName?: string;
}

const incoming = "incoming";
const failed = JSON.stringify({ ok: false });
const transferLimit = 67108864;
const documentTypes = [
  "application/x-gnumeric",
  "application/vnd.oasis.opendocument.spreadsheet",
  "text/csv"
];
const documentExtensions = ["gnumeric", "ods", "csv"];

function lastIndex(text: string, mark: string): number {
  let found = -1;
  for (let index = 0; index < text.length; index++) {
    if (text.charAt(index) === mark) {
      found = index;
    }
  }
  return found;
}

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
  renameSheet: "ns",
  duplicateSheet: "ns",
  moveSheet: "nn",
  deleteSheet: "n",
  setSheetTabColor: "nn",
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
  releaseRange: "n",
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
  engine: WorkbookEngine,
  grant: (token: number, image: Resource | undefined) => boolean,
  transfers = { importFile, exportFile, poll: pollTransfer, cancel }
) {
  const folders = ["apps", "workbook", "documents"];
  const pointer = privateDocumentPath(dataTree, folders, "active.txt");
  function fileName(index: number, name: string = engine.privateName): string {
    return index === 0 ? name : String(index + 1) + "-" + name;
  }
  function file(index: number): string | undefined {
    return privateDocumentPath(dataTree, folders, fileName(index));
  }
  function source(index: number): string | undefined {
    const target = file(index);
    if (target === undefined || engine.legacyName === undefined) return target;
    const name = fileName(index, engine.legacyName);
    const legacy = privateDocumentPath(dataTree, folders, name);
    return legacy === undefined ? undefined : workbookSource(target, legacy);
  }
  function exists(index: number): boolean {
    const path = source(index);
    return path !== undefined && access(path);
  }
  const previous = pointer === undefined ? undefined : readText(pointer, 20);
  const stored = previous === undefined ? 0 : Number(previous);
  let slot =
    stored > 0 && stored < 2147483647 && stored === Math.floor(stored) && exists(stored)
      ? stored
      : 0;
  const path = source(slot);
  let workbook: Workbook | null =
    path === undefined ? null : access(path) ? engine.open(path) : engine.create();
  let id = 1;
  let nextSnapshot = 1;
  let snapshots: ({ token: number; snapshot: Snapshot } | undefined)[] = [];
  let nextRange = 0;
  const ranges = new Map<number, Clipboard>();
  let chartTokens: boolean[] = [];
  let transfer = 0;
  let stagedExport = "";

  function clearExport() {
    if (stagedExport) unlink(stagedExport);
    stagedExport = "";
  }

  function release(value: (Clipboard | Snapshot) & { release?: () => void }): void {
    value.release?.();
  }

  function close() {
    if (transfer !== 0) {
      transfers.cancel(transfer);
      transfer = 0;
    }
    clearExport();
    ranges.forEach(release);
    for (const entry of snapshots) {
      if (entry) release(entry.snapshot);
    }
    if (workbook !== null) {
      workbook.free();
    }
    workbook = null;
    snapshots = [];
    ranges.clear();
    for (let token = 0; token < chartTokens.length; token++) {
      if (chartTokens[token]) {
        grant(token, undefined);
      }
    }
    chartTokens = [];
  }

  function activate(index: number, next: Workbook): boolean {
    if (pointer === undefined) {
      return false;
    }
    const temporary = pointer + ".tmp";
    unlink(temporary);
    if (!writeNewText(temporary, String(index)) || !rename(temporary, pointer)) {
      unlink(temporary);
      return false;
    }
    close();
    workbook = next;
    slot = index;
    id++;
    return true;
  }

  function move(direction: number): boolean {
    const index = slot + direction;
    if (transfer !== 0 || index < 0) {
      return false;
    }
    const path = source(index);
    const next = path === undefined ? null : engine.open(path);
    if (next === null) {
      return false;
    }
    if (activate(index, next)) {
      return true;
    }
    next.free();
    return false;
  }

  function add(next: Workbook | null): boolean {
    if (next === null) {
      return false;
    }
    let index = slot;
    while (exists(index)) {
      index++;
    }
    const target = file(index);
    if (transfer === 0 && target !== undefined && next.save(target, true)) {
      if (activate(index, next)) {
        return true;
      }
      unlink(target);
    }
    next.free();
    return false;
  }

  function importDocument(selected: string): boolean {
    return add(engine.open(selected));
  }

  function folder(): string | undefined {
    const target = file(slot);
    return target === undefined ? undefined : target.slice(0, lastIndex(target, "/"));
  }

  function startPick(saveAs: boolean): string {
    const root = folder();
    if (transfer !== 0 || root === undefined) {
      return result("error");
    }
    const picker = {
      title: saveAs ? "Save document" : "Open document",
      confirm: saveAs ? "Save" : "Open",
      cancel: "Cancel",
      types: documentTypes
    };
    // Another window can be exporting from the same private documents folder.
    const output = saveAs ? "outgoing-" + randomId() + ".gnumeric" : "";
    if (saveAs) {
      stagedExport = root + "/" + output;
      if (workbook === null || !workbook.save(stagedExport, true)) {
        clearExport();
        return result("error");
      }
    }
    const started = saveAs
      ? transfers.exportFile(picker, root, output, "workbook.gnumeric", transferLimit)
      : transfers.importFile(picker, root, incoming, transferLimit);
    if (started.state !== "started") {
      clearExport();
      return result("error");
    }
    transfer = started.id;
    return result("pending");
  }

  function adopt(chosen: string): boolean {
    const root = folder();
    if (root === undefined) {
      return false;
    }
    const source = root + "/" + incoming;
    const dot = lastIndex(chosen, ".");
    let extension = "";
    for (let index = 0; dot >= 0 && index < documentExtensions.length; index++) {
      if (equalIgnoringCase(chosen.slice(dot + 1), documentExtensions[index])) {
        extension = documentExtensions[index];
      }
    }
    const typed = source + "." + extension;
    if (extension === "" || !rename(source, typed)) {
      unlink(source);
      return false;
    }
    const imported = importDocument(typed);
    unlink(typed);
    return imported;
  }

  function pollPick(): string {
    if (transfer === 0) {
      return result("error");
    }
    const status = transfers.poll(transfer);
    if (status.state === "pending") {
      return result("pending");
    }
    transfer = 0;
    const exporting = stagedExport !== "";
    clearExport();
    if (status.state === "cancelled") {
      return result("cancelled");
    }
    if (exporting && status.state === "downloading") {
      return result("ready");
    }
    if (status.state !== "done") {
      return result("error");
    }
    return result(exporting || adopt(status.name) ? "ready" : "error");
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
      release(snapshot);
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

  function snapshotAction(book: Workbook, token: number, discard: boolean): string {
    for (let index = 0; index < snapshots.length; index++) {
      const entry = snapshots[index];
      if (entry !== undefined && entry.token === token) {
        if (discard) {
          release(entry.snapshot);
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
      const target = file(slot);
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
    if (op === "renameSheet") {
      return result(book.renameSheet(a, args[1] as string));
    }
    if (op === "duplicateSheet") {
      return result(book.duplicateSheet(a, args[1] as string));
    }
    if (op === "moveSheet") {
      return result(book.moveSheet(a, b));
    }
    if (op === "deleteSheet") {
      return result(book.deleteSheet(a));
    }
    if (op === "setSheetTabColor") {
      return result(book.setSheetTabColor(a, b));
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
      // A sort holds one range per row alongside the user's clipboard.
      if (ranges.size >= 100001) return failed;
      const range = book.copyRange(a, b, c, d, e);
      if (!range) return failed;
      const token = ++nextRange;
      ranges.set(token, range);
      return result({ token, rows: range.rows(), columns: range.columns() });
    }
    if (op === "releaseRange") {
      const range = ranges.get(a);
      if (!range) return result(false);
      release(range);
      return result(ranges.delete(a));
    }
    if (op === "pasteRange") {
      const range = ranges.get(d);
      return result(range !== undefined && book.pasteRange(a, b, c, range));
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
      return workbook ? result({ id, name: fileName(slot) }) : failed;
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
    if (op === "newDocument") {
      return result(transfer === 0 && add(engine.create()));
    }
    if (op === "pick") {
      return typeof args[0] === "boolean" ? startPick(args[0]) : failed;
    }
    if (op === "pickPoll") {
      return pollPick();
    }
    return workbook && request.id === id && validArgs(op, args)
      ? call(op, workbook, args)
      : failed;
  }

  return {
    broker,
    importDocument,
    close,
    move,
    hasPrevious: () => slot > 0,
    hasNext: () => exists(slot + 1)
  };
}
