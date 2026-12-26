import { parseJson } from "ziran";
import type { EmbeddedBroker } from "ziran/embedded-app/embedded";
import { isObject } from "ziran/json/json";
import type {
  DocumentStorage,
  DocumentVersion,
  DocumentWrite
} from "ziran/storage/client";

const failed = JSON.stringify({ ok: false });

function version(value: unknown): DocumentVersion | undefined {
  if (isObject(value)) {
    if (value.missing === true && value.text === undefined) {
      return { missing: true };
    }
    if (value.missing === undefined && typeof value.text === "string") {
      return { text: value.text };
    }
  }
  return undefined;
}

export function toolBroker(
  storage: DocumentStorage,
  extra?: EmbeddedBroker,
  onWrite?: (name: string, write: DocumentWrite | undefined) => void
): EmbeddedBroker {
  let sequence = 0;
  const tickets: ({ id: string; write: DocumentWrite } | undefined)[] = [];

  return (service, raw) => {
    if (service !== "storage") {
      return extra === undefined ? undefined : extra(service, raw);
    }
    const parsed = parseJson(raw);
    if (!parsed.ok || !isObject(parsed.value)) {
      return failed;
    }
    const request = parsed.value;
    if (request.op === "ready") {
      return storage.failed()
        ? failed
        : JSON.stringify({ ok: true, ready: storage.ready() });
    }
    if (request.op === "status") {
      for (let index = 0; index < tickets.length; index++) {
        const ticket = tickets[index];
        if (ticket !== undefined && ticket.id === request.id) {
          let state = "pending";
          if (ticket.write.done()) {
            state = "done";
          } else if (ticket.write.conflict()) {
            state = "conflict";
          } else if (ticket.write.failed()) {
            state = "failed";
          }
          if (state !== "pending") {
            tickets[index] = undefined;
          }
          return JSON.stringify({ ok: true, state });
        }
      }
      return failed;
    }
    const file = request.name;
    if (request.namespace !== "" || typeof file !== "string") {
      return failed;
    }
    if (request.op === "read") {
      return JSON.stringify(storage.read(file));
    }
    let slot = 0;
    while (slot < tickets.length && tickets[slot] !== undefined) {
      slot++;
    }
    if (slot >= 1024) {
      return failed;
    }
    let write: DocumentWrite | undefined;
    if (request.op === "write" && typeof request.text === "string") {
      write = storage.write(file, request.text);
    } else if (request.op === "remove") {
      write = storage.remove(file);
    } else {
      const expected = version(request.expected);
      if (expected !== undefined) {
        if (request.op === "casWrite" && typeof request.text === "string") {
          write = storage.writeIf(file, request.text, expected);
        } else if (request.op === "casRemove") {
          write = storage.removeIf(file, expected);
        }
      }
    }
    onWrite?.(file, write);
    if (write === undefined) {
      return failed;
    }
    sequence++;
    const id = "" + sequence;
    if (slot === tickets.length) {
      tickets.push({ id, write });
    } else {
      tickets[slot] = { id, write };
    }
    return JSON.stringify({ ok: true, id });
  };
}
