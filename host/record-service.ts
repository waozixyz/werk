import { parseJson } from "ziran";
import { isObject } from "ziran/json/json";
import type { DocumentStorage, DocumentWrite } from "ziran/storage/client";
import type { LocalKey } from "./local-key";
import { browserRecords, protectedRecords, recordStore } from "./record-store";
import {
  changeRecord,
  recordIndex,
  validRecordId,
  validRecordValue
} from "./record-table";

interface Ticket {
  id: string;
  write: DocumentWrite;
}

const error = '{"state":"error"}';
const working = '{"state":"pending"}';
const missing = '{"state":"missing"}';
const conflict = '{"state":"conflict"}';

interface RecordChange {
  id: string;
  value: string;
  remove: boolean;
}

function changes(request: Record<string, unknown>): RecordChange[] | undefined {
  const items = request.op === "change" ? request.items : [request];
  if (!Array.isArray(items) || items.length < 1 || items.length > 128) {
    return undefined;
  }
  const result: RecordChange[] = [];
  const seen: Record<string, boolean> = {};
  for (let at = 0; at < items.length; at++) {
    const item: unknown = items[at];
    if (!isObject(item) || typeof item.id !== "string" || !validRecordId(item.id)) {
      return undefined;
    }
    const id = item.id;
    const remove = item.op === "remove";
    const value = remove ? "" : item.value;
    if (
      (item.op !== "write" && !remove) ||
      typeof value !== "string" ||
      !validRecordValue(value) ||
      seen["id/" + id]
    ) {
      return undefined;
    }
    seen["id/" + id] = true;
    result.push({ id, value, remove });
  }
  return result;
}

export function recordsService(data: DocumentStorage, app: string, key: LocalKey) {
  const store = recordStore(
    data,
    app + ".txt",
    key.platform() === "web"
      ? browserRecords()
      : protectedRecords("records/" + app, key.get)
  );
  let sequence = 0;
  let ticket: Ticket | undefined;

  return (raw: string): string => {
    if (raw.length > 160000) {
      return error;
    }
    const message = parseJson(raw);
    if (!message.ok || !isObject(message.value)) {
      return error;
    }
    const request = message.value;
    if (request.op === "retry") {
      key.retry();
      return '{"state":"done"}';
    }
    if (request.op === "status") {
      if (ticket === undefined || ticket.id !== request.id) {
        return error;
      }
      if (ticket.write.done()) {
        ticket = undefined;
        return '{"state":"done"}';
      }
      if (ticket.write.conflict()) {
        ticket = undefined;
        return conflict;
      }
      if (ticket.write.failed()) {
        ticket = undefined;
        return error;
      }
      return working;
    }
    if (!data.ready()) {
      return data.failed() ? error : working;
    }
    const snapshot = store.snapshot();
    if (snapshot === undefined) {
      return key.state() === "pending" ? working : error;
    }
    if (request.op === "list") {
      if (request.version === snapshot.revision) {
        return '{"state":"current"}';
      }
      const items: { id: string; value: string }[] = [];
      for (let index = 0; index < snapshot.rows.length; index += 1) {
        const row = snapshot.rows[index];
        if (!row.deleted) {
          items.push({ id: row.id, value: row.value });
        }
      }
      return JSON.stringify({ state: "done", version: snapshot.revision, items });
    }
    if (request.op === "read") {
      const id = request.id;
      if (typeof id !== "string" || !validRecordId(id)) {
        return error;
      }
      const index = recordIndex(snapshot.rows, id);
      return index < 0 || snapshot.rows[index].deleted
        ? missing
        : JSON.stringify({ state: "done", value: snapshot.rows[index].value });
    }
    if (ticket !== undefined) {
      return working;
    }
    if (request.version !== undefined && request.version !== snapshot.revision) {
      return conflict;
    }
    const edits = changes(request);
    if (edits === undefined) {
      return error;
    }
    const stamp = String(Date.now());
    for (let at = 0; at < edits.length; at++) {
      const edit = edits[at];
      if (
        !changeRecord(snapshot.rows, edit.id, edit.value, edit.remove, stamp, false)
      ) {
        return error;
      }
    }
    const write = store.write(snapshot);
    if (write === undefined) {
      return key.state() === "pending" ? working : error;
    }
    sequence += 1;
    ticket = { id: String(sequence), write };
    return JSON.stringify({ state: "pending", id: ticket.id });
  };
}
