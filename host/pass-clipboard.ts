import { parseJson } from "ziran";
import { service } from "ziran";
import { isObject } from "ziran/json/json";

const timedClipboard = service("clipboard");

function decode(reply: string | undefined): Record<string, unknown> | undefined {
  if (reply === undefined) {
    return undefined;
  }
  const parsed = parseJson(reply);
  return parsed.ok && isObject(parsed.value) ? parsed.value : undefined;
}

export function passClipboard() {
  let tick = false;

  function call(request: Record<string, unknown>): string | undefined {
    if (request.command === "copy-status") {
      return timedClipboard(JSON.stringify({ command: "status" }));
    }
    if (
      request.command !== "copy" ||
      typeof request.value !== "string" ||
      request.value.length < 5 ||
      request.value.length > 35 ||
      typeof request.seconds !== "number" ||
      Math.floor(request.seconds) !== request.seconds ||
      !(request.seconds >= 0 && request.seconds <= 3600)
    ) {
      return undefined;
    }
    for (let i = 0; i < request.value.length; i++) {
      const code = request.value.charCodeAt(i);
      if (code < 33 || code > 126) {
        return undefined;
      }
    }
    const response = timedClipboard(
      JSON.stringify({
        command: "write",
        value: request.value,
        seconds: request.seconds
      })
    );
    const status = decode(response);
    if (
      status !== undefined &&
      (status.state === "done" || status.state === "pending")
    ) {
      tick = request.seconds !== 0;
    }
    return response;
  }

  function frame(): void {
    if (tick) {
      const response = decode(timedClipboard(JSON.stringify({ command: "tick" })));
      tick = response !== undefined && response.state === "pending";
    }
  }

  function auth(request: Record<string, unknown>): string | undefined {
    if (request.command === "copy-status") {
      return call(request);
    }
    const value = request.value;
    if (
      request.command !== "copy" ||
      typeof value !== "string" ||
      value.length < 6 ||
      value.length > 8
    ) {
      return undefined;
    }
    for (let at = 0; at < value.length; at++) {
      const code = value.charCodeAt(at);
      if (code < 48 || code > 57) {
        return undefined;
      }
    }
    return call({ command: "copy", value, seconds: 30 });
  }

  return { call, auth, frame };
}
