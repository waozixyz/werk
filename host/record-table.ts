import { concat } from "../../../../modules/text/concat";
import { byteLength } from "../../../../modules/text/utf8";

const maxRecords = 256;
const maxFileBytes = 360448;
const maxValueBytes = 1024;

export interface RecordRow {
  id: string;
  updated: string;
  deleted: boolean;
  dirty: boolean;
  value: string;
}

export function validRecordId(id: string): boolean {
  if (id.length === 0 || id.length > 64) {
    return false;
  }
  for (let at = 0; at < id.length; at++) {
    const code = id.charCodeAt(at);
    if (
      !(code >= 48 && code <= 57) &&
      !(code >= 65 && code <= 90) &&
      !(code >= 97 && code <= 122) &&
      code !== 45 &&
      code !== 46 &&
      code !== 95
    ) {
      return false;
    }
  }
  return true;
}

export function validRecordValue(value: string): boolean {
  return (
    byteLength(value) <= maxValueBytes &&
    !value.includes("\0") &&
    !value.includes("\t") &&
    !value.includes("\n")
  );
}

// The on-disk timestamp can have 18 digits. Keep its normalized decimal text
// so an edit never rounds an existing stamp to the same value.
function timestamp(text: string): string | undefined {
  if (text.length === 0 || text.length > 18) {
    return undefined;
  }
  let first = -1;
  for (let at = 0; at < text.length; at++) {
    const digit = text.charCodeAt(at) - 48;
    if (digit < 0 || digit > 9) {
      return undefined;
    }
    if (first < 0 && digit !== 0) {
      first = at;
    }
  }
  return first < 0 ? "0" : text.slice(first);
}

function newer(left: string, right: string): boolean {
  if (left.length !== right.length) {
    return left.length > right.length;
  }
  for (let at = 0; at < left.length; at++) {
    const l = left.charCodeAt(at),
      r = right.charCodeAt(at);
    if (l !== r) {
      return l > r;
    }
  }
  return false;
}

function advance(text: string): string | undefined {
  let last = text.length - 1;
  let tail = "";
  while (last >= 0 && text.charCodeAt(last) === 57) {
    tail += "0";
    last--;
  }
  if (last < 0) {
    return text.length < 18 ? "1" + tail : undefined;
  }
  return text.slice(0, last) + String.fromCharCode(text.charCodeAt(last) + 1) + tail;
}

function parseRow(line: string): RecordRow | undefined {
  const idEnd = line.indexOf("\t");
  if (idEnd < 0) {
    return undefined;
  }
  const stampEnd = line.indexOf("\t", idEnd + 1);
  const kindEnd = line.indexOf("\t", stampEnd + 1);
  const dirtyEnd = line.indexOf("\t", kindEnd + 1);
  if (stampEnd <= idEnd || kindEnd !== stampEnd + 2 || dirtyEnd <= kindEnd) {
    return undefined;
  }
  const id = line.slice(0, idEnd);
  const updated = timestamp(line.slice(idEnd + 1, stampEnd));
  const kind = line.charAt(stampEnd + 1);
  const value = line.slice(dirtyEnd + 1);
  if (
    updated === undefined ||
    (kind !== "V" && kind !== "D") ||
    !validRecordId(id) ||
    !validRecordValue(value)
  ) {
    return undefined;
  }
  return {
    id,
    updated,
    deleted: kind === "D",
    dirty: line.slice(kindEnd + 1, dirtyEnd) === "1",
    value
  };
}

export function readRecordTable(text: string): RecordRow[] | undefined {
  if (byteLength(text) >= maxFileBytes) {
    return undefined;
  }
  const rows: RecordRow[] = [];
  let start = 0;
  while (start < text.length && rows.length < maxRecords) {
    const newline = text.indexOf("\n", start);
    const end = newline < 0 ? text.length : newline;
    const row = parseRow(text.slice(start, end));
    if (row !== undefined) {
      rows.push(row);
    }
    start = end + 1;
  }
  return rows;
}

export function writeRecordTable(rows: RecordRow[]): string | undefined {
  if (rows.length > maxRecords) {
    return undefined;
  }
  const lines: string[] = [];
  for (let at = 0; at < rows.length; at++) {
    const row = rows[at];
    const updated = timestamp(row.updated);
    if (
      !validRecordId(row.id) ||
      !validRecordValue(row.value) ||
      updated === undefined
    ) {
      return undefined;
    }
    lines.push(
      row.id +
        "\t" +
        updated +
        (row.deleted ? "\tD\t" : "\tV\t") +
        (row.dirty ? "1\t" : "0\t") +
        row.value +
        "\n"
    );
  }
  return concat(lines);
}

export function recordIndex(rows: RecordRow[], id: string): number {
  for (let at = 0; at < rows.length; at++) {
    if (rows[at].id === id) {
      return at;
    }
  }
  return -1;
}

export function changeRecord(
  rows: RecordRow[],
  id: string,
  value: string,
  deleted: boolean,
  updated: string,
  remote: boolean
): boolean {
  let stamp = timestamp(updated);
  if (stamp === undefined || !validRecordId(id) || !validRecordValue(value)) {
    return false;
  }
  const index = recordIndex(rows, id);
  if (index < 0) {
    if (rows.length >= maxRecords || (deleted && !remote)) {
      return false;
    }
    rows.push({
      id,
      updated: stamp,
      deleted,
      dirty: !remote,
      value: deleted ? "" : value
    });
    return true;
  }
  if (!newer(stamp, rows[index].updated)) {
    if (remote) {
      return false;
    }
    stamp = advance(rows[index].updated);
    if (stamp === undefined) {
      return false;
    }
  }
  rows[index] = {
    id,
    updated: stamp,
    deleted,
    dirty: !remote,
    value: deleted ? "" : value
  };
  return true;
}

export function markRecordSynced(
  rows: RecordRow[],
  id: string,
  updated: string
): boolean {
  const index = recordIndex(rows, id);
  if (index < 0 || !rows[index].dirty || rows[index].updated !== timestamp(updated)) {
    return false;
  }
  rows[index].dirty = false;
  return true;
}
