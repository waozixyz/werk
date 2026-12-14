import { parseJson, service } from "ziran";
import { isObject } from "ziran/json/json";
import { encodeUtf8 } from "ziran/text/utf8";
import { clear, recipe, render } from "./recipe";
import type { PassOptions } from "./recipe";

const crypto = service("crypto");

export type GenerationResult =
  | { state: "done"; password: string }
  | { state: "pending" | "cancelled" }
  | { state: "error"; error: string };

interface Generation {
  frame: () => GenerationResult;
  cancel: () => void;
}

type StartResult = { ok: true; generation: Generation } | { ok: false; error: string };
const deriveError = "Could not derive the password";

function derive(request: Record<string, unknown>): Record<string, unknown> {
  const response = crypto(JSON.stringify(request));
  if (response !== undefined) {
    const decoded = parseJson(response);
    if (decoded.ok && isObject(decoded.value)) {
      return decoded.value;
    }
  }
  return { state: "error" };
}

export function generate(
  site: string,
  login: string,
  master: string,
  options: PassOptions
): StartResult {
  const current = recipe(site, login, options);
  if (typeof current === "string") {
    return { ok: false, error: current };
  }
  const password = encodeUtf8(master);
  const started = derive({ op: "start", password, salt: current.salt });
  clear(password);
  if (started.state !== "started" || typeof started.id !== "number") {
    return { ok: false, error: deriveError };
  }
  const id = started.id;
  let active = true;
  return {
    ok: true,
    generation: {
      frame: () => {
        if (!active) {
          return { state: "cancelled" };
        }
        const result = derive({ op: "poll", id });
        if (result.state === "pending") {
          return { state: "pending" };
        }
        active = false;
        if (
          result.state !== "done" ||
          !Array.isArray(result.bytes) ||
          result.bytes.length !== 32
        ) {
          return { state: "error", error: deriveError };
        }
        const bytes = result.bytes as number[];
        const output = render(current, bytes);
        clear(bytes);
        return { state: "done", password: output };
      },
      cancel: () => {
        if (active) {
          crypto(JSON.stringify({ op: "cancel", id }));
          active = false;
        }
      }
    }
  };
}

const emoji = [
  "🐶",
  "🐱",
  "🐭",
  "🐹",
  "🐰",
  "🦊",
  "🐻",
  "🐼",
  "🐨",
  "🐯",
  "🦁",
  "🐮",
  "🐷",
  "🐸",
  "🐵",
  "🐔",
  "🐧",
  "🦉",
  "🐺",
  "🐴",
  "🦄",
  "🐝",
  "🦋",
  "🐢",
  "🍎",
  "🍊",
  "🍋",
  "🍉",
  "🍇",
  "🍓",
  "🍒",
  "🍑",
  "🥑",
  "🌽",
  "🍕",
  "🍔",
  "🍟",
  "🍩",
  "🌵",
  "🌲",
  "🌳",
  "🌴",
  "🌱",
  "🌻",
  "🌸",
  "🌈",
  "⭐",
  "🌙",
  "🔥",
  "💧",
  "⛄",
  "🎉",
  "🎸",
  "🎯",
  "🎲",
  "🎁",
  "🚀",
  "🚗",
  "⚓",
  "🎨",
  "🔑",
  "💡",
  "📚",
  "🎧"
];

export function fingerprint(master: string): string {
  const bytes = encodeUtf8(master);
  const reply = derive({ op: "fingerprint", bytes });
  clear(bytes);
  if (!Array.isArray(reply.bytes) || reply.bytes.length !== 4) {
    return "";
  }
  const digest = reply.bytes as number[];
  const result =
    emoji[digest[0] & 63] +
    emoji[digest[1] & 63] +
    emoji[digest[2] & 63] +
    emoji[digest[3] & 63];
  clear(digest);
  return result;
}
