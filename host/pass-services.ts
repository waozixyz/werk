import { parseJson } from "ziran";
import { start, poll, cancel } from "ziran/crypto-module/pbkdf2";
import type { Result } from "ziran/crypto-module/pbkdf2";
import { digestSha256 } from "ziran/crypto-module/sha256";
import { isObject } from "ziran/json/json";

const rejected = JSON.stringify({ state: "error", error: "request" });

export function passServices() {
  let derivation: number | undefined;

  function derive(raw: string): string {
    if (raw.length > 6300) {
      return rejected;
    }
    const parsed = parseJson(raw);
    if (!parsed.ok || !isObject(parsed.value)) {
      return rejected;
    }
    const request = parsed.value;
    if (request.op === "fingerprint") {
      if (!Array.isArray(request.bytes) || request.bytes.length > 1024) {
        return rejected;
      }
      const digest = digestSha256(request.bytes as number[]);
      return digest === undefined
        ? rejected
        : JSON.stringify({ bytes: [digest[0], digest[1], digest[2], digest[3]] });
    }

    let result: Result;
    if (request.op === "start") {
      if (
        derivation !== undefined ||
        !Array.isArray(request.password) ||
        request.password.length > 1024 ||
        !Array.isArray(request.salt) ||
        request.salt.length > 508
      ) {
        return rejected;
      }
      result = start(
        request.password as number[],
        request.salt as number[],
        100000,
        32
      );
      if (result.state === "started") {
        derivation = result.id;
      }
    } else {
      if (
        derivation === undefined ||
        request.id !== derivation ||
        (request.op !== "poll" && request.op !== "cancel")
      ) {
        return rejected;
      }
      result = request.op === "poll" ? poll(derivation) : cancel(derivation);
      if (result.state !== "pending") {
        derivation = undefined;
      }
    }
    return JSON.stringify(result);
  }

  function close() {
    if (derivation !== undefined) {
      cancel(derivation);
      derivation = undefined;
    }
  }

  return { derive, close };
}
