import { parseJson } from "ziran";
import { service } from "ziran";
import { isObject } from "ziran/json/json";

const picker = service("qr");
const error = '{"state":"error"}';

export function authFiles() {
  let ticket = "";

  function call(raw: string): string {
    if (raw.length > 256) {
      return error;
    }
    const decoded = parseJson(raw);
    if (!decoded.ok || !isObject(decoded.value)) {
      return error;
    }
    const request = decoded.value;
    const op = request.op;
    if (op === "available") {
      return picker('{"op":"available"}') ?? error;
    }
    if (op === "open" && ticket === "") {
      const reply = picker('{"op":"open"}') ?? error;
      const result = parseJson(reply);
      if (
        result.ok &&
        isObject(result.value) &&
        result.value.state === "pending" &&
        typeof result.value.id === "string"
      ) {
        ticket = result.value.id;
      }
      return reply;
    }
    if ((op !== "poll" && op !== "cancel") || ticket === "" || request.id !== ticket) {
      return error;
    }
    const reply = picker(JSON.stringify({ op, id: ticket })) ?? error;
    const result = parseJson(reply);
    if (
      op === "cancel" ||
      !result.ok ||
      !isObject(result.value) ||
      result.value.state !== "pending"
    ) {
      ticket = "";
    }
    return reply;
  }

  function close(): void {
    if (ticket !== "") {
      picker(JSON.stringify({ op: "cancel", id: ticket }));
      ticket = "";
    }
  }

  return { call, close };
}
