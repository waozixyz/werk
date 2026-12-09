import { randomId } from "ziran";
import { decodeHex } from "../../../../modules/bytes/hex";
import type {
  DocumentStorage,
  DocumentVersion,
  DocumentWrite
} from "../../../../modules/storage/client";
import { isLocalSeal, openLocalText, sealLocalText } from "./local-seal";
import { readRecordTable, writeRecordTable } from "./record-table";
import type { RecordRow } from "./record-table";

interface RecordCodec {
  open: (wire: string) => string | undefined;
  seal: (plain: string) => string | undefined;
}

export interface RecordSnapshot {
  rows: RecordRow[];
  revision: number;
  expected: DocumentVersion;
}

function copy(row: RecordRow): RecordRow {
  return {
    id: row.id,
    updated: row.updated,
    deleted: row.deleted,
    dirty: row.dirty,
    value: row.value
  };
}

// Read the original cleartext files as well as sealed files. Writes need the
// device key and bind the ciphertext to the same purpose as legacy Werkzeug.
export function protectedRecords(
  purpose: string,
  getKey: () => number[] | undefined
): RecordCodec {
  return {
    open: (wire) => {
      if (!isLocalSeal(wire)) {
        return wire;
      }
      const key = getKey();
      return key === undefined ? undefined : openLocalText(key, purpose, wire);
    },
    seal: (plain) => {
      const key = getKey();
      if (key === undefined) {
        return undefined;
      }
      const nonce = decodeHex(randomId() + randomId().slice(0, 16));
      return nonce === undefined
        ? undefined
        : sealLocalText(key, nonce, purpose, plain);
    }
  };
}

// Web records already use the cleartext IDBFS format. A sealed native file
// must fail to load if copied there because its key stays on the device.
export function browserRecords(): RecordCodec {
  return {
    open: (wire) => (isLocalSeal(wire) ? undefined : wire),
    seal: (plain) => plain
  };
}

export function recordStore(
  storage: DocumentStorage,
  file: string,
  codec: RecordCodec
) {
  let wire: string | undefined;
  let read = false;
  let revision = 0;
  let rows: RecordRow[] = [];

  function snapshot(): RecordSnapshot | undefined {
    const current = storage.read(file);
    if (!current.ok) {
      return undefined;
    }
    const content = current.missing ? undefined : current.text;
    if (!read || wire !== content) {
      const text = content === undefined ? "" : codec.open(content);
      if (text === undefined) {
        return undefined;
      }
      const table = readRecordTable(text);
      if (table === undefined) {
        return undefined;
      }
      rows = table;
      wire = content;
      read = true;
      revision++;
    }
    return {
      rows: rows.map(copy),
      revision,
      expected: content === undefined ? { missing: true } : { text: content }
    };
  }

  function write(before: RecordSnapshot): DocumentWrite | undefined {
    const rows = writeRecordTable(before.rows);
    const sealed = rows === undefined ? undefined : codec.seal(rows);
    return sealed === undefined
      ? undefined
      : storage.writeIf(file, sealed, before.expected);
  }

  return { snapshot, write };
}
