import { parseJson } from "ziran";
import { service } from "ziran";
import { decodeHex, encodeHex } from "ziran/bytes/hex";
import { blake2b } from "ziran/crypto-module/blake2b";
import { isObject } from "ziran/json/json";
import { encodeUtf8 } from "ziran/text/utf8";

const secrets = service("device-secret");

function request(fields: Record<string, unknown>): Record<string, unknown> | undefined {
  const result = secrets(JSON.stringify(fields));
  if (result === undefined) {
    return undefined;
  }
  const decoded = parseJson(result);
  return decoded.ok && isObject(decoded.value) ? decoded.value : undefined;
}

export interface LocalKey {
  platform: () => string;
  get: (create: boolean) => number[] | undefined;
  retry: () => void;
  state: () => string;
}

export function localKey(): LocalKey {
  let key: number[] | undefined;
  let state = "idle";
  let scope = "";
  let kind = "";

  function platform(): string {
    if (kind === "") {
      const platform = request({ op: "kind" });
      if (platform !== undefined && typeof platform.value === "string") {
        kind = platform.value;
      }
    }
    return kind;
  }

  function handle(response: Record<string, unknown> | undefined): void {
    if (
      response !== undefined &&
      response.state === "done" &&
      typeof response.value === "string"
    ) {
      const bytes = decodeHex(response.value);
      if (bytes !== undefined && bytes.length === 32) {
        key = bytes;
        state = "ready";
        return;
      }
    }
    state =
      response !== undefined && response.state === "pending"
        ? "pending"
        : response !== undefined && response.state === "missing"
          ? "missing"
          : "error";
  }

  function begin(create: boolean): void {
    const host = platform();
    if (host === "android") {
      handle(
        request({
          op: "local",
          alias: "werk_local_storage_v1",
          file: ".local-key",
          create
        })
      );
      return;
    }
    if (host !== "linux") {
      state = "error";
      return;
    }
    if (scope === "") {
      const root = request({ op: "root", override: "WERK_DATA", directory: "werk" });
      if (root === undefined || typeof root.value !== "string") {
        state = "error";
        return;
      }
      const input = encodeUtf8("werkzeug-local-scope-1\n" + root.value);
      const digest = input.length < 1056 ? blake2b(input, 16) : undefined;
      if (digest === undefined) {
        state = "error";
        return;
      }
      scope = encodeHex(digest);
    }
    handle(
      request({
        op: "local",
        schema: "xyz.waozi.werk.LocalKey",
        attribute: "scope",
        scope,
        label: "Werkzeug local encryption key",
        create
      })
    );
  }

  function get(create: boolean): number[] | undefined {
    if (state === "pending") {
      handle(request({ op: "local-poll" }));
    }
    if (state === "idle" || (state === "missing" && create)) {
      begin(create);
    }
    return key;
  }

  function retry(): void {
    if (state === "missing" || state === "error") {
      state = "idle";
    }
  }

  return { platform, get, retry, state: () => state };
}
