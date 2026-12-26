import { randomId } from "ziran";
import { decodeHex, encodeHex, isHex } from "ziran/bytes/hex";
import { blake2b } from "ziran/crypto/blake2b";
import { open, seal } from "ziran/crypto/xchacha20-poly1305";
import { isObject } from "ziran/json/json";
import { decodeUtf8, encodeUtf8 } from "ziran/text/utf8";
import { formatUtc } from "ziran/time/utc";
import {
  changeRecord, markRecordSynced, newer, recordIndex, timestamp,
  validRecordId, validRecordValue
} from "./record-table";
import type { RecordRow } from "./record-table";

const collection = "private.werkzeug.v1.auth";

// Legacy UtcText emits the last four year digits and always includes millis.
// Reduce by whole Gregorian cycles before converting an 18-digit stamp. The
// full decimal stamp inside the seal is authoritative for ordering.
function utc(stamp: string): string {
  let ms = 0;
  for (let i = 0; i < stamp.length; i++) {
    ms = (ms * 10 + Number(stamp[i])) % 315569520000000; // 10,000 years
  }
  const wrap = ms > 253402300799999;
  let text = formatUtc(wrap ? ms - 63113904000000 : ms); // back 2,000 years
  if (wrap) text = String(Number(text[0]) - 8) + text.slice(1);
  return text.length === 20 ? text.slice(0, 19) + ".000Z" : text;
}

interface Wire {
  collection: string;
  id: string;
  key_id: string;
  nonce: string;
  ciphertext: string;
  updated_at: string;
  schema_version: number;
}

export function authSyncRecords(accountId: string, vaultHex: string) {
  if (!isHex(accountId, 64) || !isHex(vaultHex, 64)) return undefined;
  const bytes = decodeHex(vaultHex);
  if (bytes === undefined) return undefined;
  const digest = blake2b(bytes, 8);
  if (digest === undefined) return undefined;
  const vault = bytes;
  const keyId = encodeHex(digest);

  function binding(id: string) {
    return encodeUtf8("werkzeug-record-1\n" + accountId + "\n" + collection + "\n" + id + "\n" + keyId);
  }

  function encrypt(row: RecordRow): Wire | undefined {
    if (!validRecordId(row.id) || !validRecordValue(row.value) ||
        timestamp(row.updated) !== row.updated) return undefined;
    const nonce = decodeHex(randomId() + randomId().slice(0, 16));
    if (nonce === undefined) return undefined;
    const plain = encodeUtf8(row.updated + "\n" + (row.deleted ? "D" : "V" + row.value));
    const cipher = seal(vault, nonce, plain, binding(row.id));
    plain.fill(0);
    if (cipher === undefined) return undefined;
    return {
      collection, id: row.id, key_id: keyId, nonce: encodeHex(nonce),
      ciphertext: encodeHex(cipher), updated_at: utc(row.updated), schema_version: 1
    };
  }

  function decrypt(item: Record<string, unknown>): RecordRow | undefined {
    const { id, nonce, ciphertext } = item;
    if (typeof id !== "string" || !validRecordId(id) || item.key_id !== keyId ||
        (item.schema_version !== undefined && item.schema_version !== 1) ||
        typeof nonce !== "string" || nonce.length !== 48 ||
        typeof ciphertext !== "string" || ciphertext.length > 2120) return undefined;
    const iv = decodeHex(nonce);
    const cipher = decodeHex(ciphertext);
    if (iv === undefined || cipher === undefined) return undefined;
    const data = open(vault, iv, cipher, binding(id));
    if (data === undefined) return undefined;
    const plain = decodeUtf8(data);
    data.fill(0);
    if (plain === undefined) return undefined;
    const end = plain.indexOf("\n");
    if (end < 1) return undefined;
    const updated = timestamp(plain.slice(0, end));
    const flag = plain.charAt(end + 1);
    const value = plain.slice(end + 2);
    if (updated === undefined || (flag !== "D" && flag !== "V") ||
        (flag === "D" && value !== "") || !validRecordValue(value)) return undefined;
    return { id, updated, deleted: flag === "D", dirty: false, value };
  }

  function prepare(rows: RecordRow[], maximumRecords: number) {
    if (!(maximumRecords >= 0 && maximumRecords <= 100 &&
          Math.floor(maximumRecords) === maximumRecords)) return undefined;
    const records: Wire[] = [];
    const sent: RecordRow[] = [];
    for (let i = 0; i < rows.length && records.length < maximumRecords; i++) {
      const row = rows[i];
      if (!row.dirty) continue;
      const wire = encrypt(row);
      if (wire === undefined) return undefined;
      records.push(wire);
      sent.push({ ...row });
    }

    // Apply only after Mesh accepts the page. A failed write can replay this
    // batch against the newest durable snapshot without mutating either input.
    function mergeRows(latest: RecordRow[], incoming: RecordRow[]) {
      const next = latest.map((row) => ({ ...row }));
      let changed = false;
      for (const row of incoming) {
        const index = recordIndex(next, row.id);
        if (index >= 0) {
          const local = next[index];
          if (newer(local.updated, row.updated)) continue;
          const same = local.value === row.value && local.deleted === row.deleted;
          // A newer tombstone or a tied conflicting write cannot silently
          // discard an offline edit. Leave both copies for resolution.
          if (!same && (local.dirty || local.updated === row.updated)) return undefined;
          if (local.updated === row.updated) continue;
        }
        if (!changeRecord(next, row.id, row.value, row.deleted, row.updated, true)) return undefined;
        changed = true;
      }
      for (const row of sent) {
        const index = recordIndex(next, row.id);
        if (index >= 0 && next[index].value === row.value && next[index].deleted === row.deleted &&
            markRecordSynced(next, row.id, row.updated)) changed = true;
      }
      return { rows: next, changed, pending: next.some((row) => row.dirty) };
    }
    function merge(latest: RecordRow[], incoming: unknown[]) {
      const decoded: RecordRow[] = [];
      for (const item of incoming) {
        if (!isObject(item) || typeof item.collection !== "string") return undefined;
        if (item.collection !== collection) continue;
        const row = decrypt(item);
        if (!row) return undefined;
        decoded.push(row);
      }
      return mergeRows(latest, decoded);
    }
    return { records, merge, mergeRows };
  }
  return { prepare };
}
