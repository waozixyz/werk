import { byteLength } from "ziran/text/utf8";
import type {
  DocumentStorage,
  DocumentVersion,
  DocumentWrite
} from "ziran/storage/client";
import { defaultOptions } from "./generate";
import type { PassOptions } from "./generate";

export interface Settings {
  autoCopy: boolean;
  clearSeconds: number;
  showFingerprint: boolean;
  options: PassOptions;
}

export interface Profile {
  name: string;
  site: string;
  login: string;
  options: PassOptions;
}

const settingsKeys = [
  "auto_copy",
  "clear_after_seconds",
  "show_fingerprint",
  "length",
  "counter",
  "lower",
  "upper",
  "digits",
  "symbols",
  "exclude"
];
const profileName = "profiles.tsv";
export const profileLimit = 64;

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function integer(text: string): number | undefined {
  if (text.length === 0) {
    return undefined;
  }
  const negative = text[0] === "-";
  const start = negative || text[0] === "+" ? 1 : 0;
  if (start === text.length) {
    return undefined;
  }
  let value = 0;
  for (let i = start; i < text.length; i++) {
    const digit = text.charCodeAt(i) - 48;
    if (digit < 0 || digit > 9 || value > Math.floor((2147483647 - digit) / 10)) {
      return undefined;
    }
    value = value * 10 + digit;
  }
  return negative ? -value : value;
}

function settingName(key: string): string {
  return ".kryon_pass_" + key + ".txt";
}

function uncarriage(line: string): string {
  return line.length !== 0 && line[line.length - 1] === "\r"
    ? line.slice(0, line.length - 1)
    : line;
}

function beforeNull(text: string): string {
  const index = text.indexOf("\0");
  return index === -1 ? text : text.slice(0, index);
}

function split(text: string, separator: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let at = text.indexOf(separator, start);
  while (at !== -1) {
    parts.push(text.slice(start, at));
    start = at + 1;
    at = text.indexOf(separator, start);
  }
  parts.push(text.slice(start));
  return parts;
}

function apply(settings: Settings, key: string, raw: string): void {
  if (key === "exclude") {
    if (byteLength(raw) < 128) {
      settings.options.exclude = beforeNull(raw);
    }
    return;
  }
  const value = integer(raw);
  if (value === undefined) {
    return;
  }
  if (key === "auto_copy") {
    settings.autoCopy = value !== 0;
  } else if (key === "clear_after_seconds") {
    settings.clearSeconds = value;
  } else if (key === "show_fingerprint") {
    settings.showFingerprint = value !== 0;
  } else if (key === "length") {
    settings.options.length = value;
  } else if (key === "counter") {
    settings.options.counter = String(value);
  } else if (key === "lower") {
    settings.options.lowercase = value !== 0;
  } else if (key === "upper") {
    settings.options.uppercase = value !== 0;
  } else if (key === "digits") {
    settings.options.digits = value !== 0;
  } else if (key === "symbols") {
    settings.options.symbols = value !== 0;
  }
}

export function readSettings(documents: DocumentStorage): Settings | undefined {
  const settings = {
    autoCopy: false,
    clearSeconds: 20,
    showFingerprint: true,
    options: defaultOptions()
  };
  const combined = documents.read("settings.cfg");
  if (!combined.ok) {
    return undefined;
  }
  if (!combined.missing) {
    const lines = split(combined.text, "\n");
    for (let i = 0; i < lines.length; i++) {
      const line = uncarriage(lines[i]);
      const at = line.indexOf("=");
      if (at !== -1) {
        apply(settings, line.slice(0, at), line.slice(at + 1));
      }
    }
  }
  for (let i = 0; i < settingsKeys.length; i++) {
    const key = settingsKeys[i];
    const document = documents.read(settingName(key));
    if (!document.ok) {
      return undefined;
    }
    if (!document.missing) {
      apply(settings, key, beforeNull(document.text));
    }
  }
  settings.options.length = clamp(settings.options.length, 5, 35);
  settings.options.counter = String(clamp(Number(settings.options.counter), 1, 999999));
  settings.clearSeconds = clamp(settings.clearSeconds, 0, 3600);
  return settings;
}

export function writeSettings(
  documents: DocumentStorage,
  settings: Settings
): DocumentWrite[] {
  const options = settings.options;
  const values = [
    settings.autoCopy ? "1" : "0",
    String(settings.clearSeconds),
    settings.showFingerprint ? "1" : "0",
    String(options.length),
    options.counter,
    options.lowercase ? "1" : "0",
    options.uppercase ? "1" : "0",
    options.digits ? "1" : "0",
    options.symbols ? "1" : "0",
    options.exclude
  ];
  const writes: DocumentWrite[] = [];
  for (let i = 0; i < settingsKeys.length; i++) {
    const pending = documents.write(settingName(settingsKeys[i]), values[i]);
    if (pending === undefined) {
      writes.push({ done: () => false, failed: () => true, conflict: () => false });
    } else {
      writes.push(pending);
    }
  }
  return writes;
}

function fits(profile: Profile): boolean {
  return (
    profile.name !== "" &&
    byteLength(profile.name) < 64 &&
    byteLength(profile.site) < 256 &&
    byteLength(profile.login) < 256 &&
    byteLength(profile.options.exclude) < 128
  );
}

function safe(value: string): boolean {
  return (
    !value.includes("\0") &&
    !value.includes("\r") &&
    !value.includes("\n") &&
    !value.includes("\t")
  );
}

export function profileError(profile: Profile): string {
  if (profile.name === "") {
    return "Profile name required";
  }
  if (!fits(profile)) {
    return "Profile field is too long";
  }
  if (
    !safe(profile.name) ||
    !safe(profile.site) ||
    !safe(profile.login) ||
    !safe(profile.options.exclude)
  ) {
    return "Profile fields cannot contain tabs or newlines";
  }
  return "";
}

function parseProfile(line: string): Profile | undefined {
  const fields = split(line, "\t");
  if (fields.length < 9) {
    return undefined;
  }
  const length = integer(fields[3]);
  const counter = integer(fields[4]);
  const lower = integer(fields[5]);
  const upper = integer(fields[6]);
  const digits = integer(fields[7]);
  const symbols = integer(fields[8]);
  if (
    length === undefined ||
    counter === undefined ||
    lower === undefined ||
    upper === undefined ||
    digits === undefined ||
    symbols === undefined
  ) {
    return undefined;
  }
  const result: Profile = {
    name: beforeNull(fields[0]),
    site: beforeNull(fields[1]),
    login: beforeNull(fields[2]),
    options: {
      length: clamp(length, 5, 35),
      counter: String(counter),
      lowercase: lower !== 0,
      uppercase: upper !== 0,
      digits: digits !== 0,
      symbols: symbols !== 0,
      exclude: beforeNull(fields[9] ?? "")
    }
  };
  return fits(result) ? result : undefined;
}

export function readProfiles(
  documents: DocumentStorage
): { version: DocumentVersion; profiles: Profile[] } | undefined {
  const file = documents.read(profileName);
  if (!file.ok) {
    return undefined;
  }
  const profiles: Profile[] = [];
  if (!file.missing) {
    const lines = split(file.text, "\n");
    for (let i = 0; i < lines.length && profiles.length < profileLimit; i++) {
      const profile = parseProfile(uncarriage(lines[i]));
      if (profile !== undefined) {
        profiles.push(profile);
      }
    }
  }
  return { version: file.missing ? { missing: true } : { text: file.text }, profiles };
}

export function writeProfiles(
  documents: DocumentStorage,
  profiles: Profile[],
  version: DocumentVersion
): DocumentWrite | undefined {
  if (profiles.length > profileLimit) {
    return undefined;
  }
  let text = "";
  for (let i = 0; i < profiles.length; i++) {
    const profile = profiles[i];
    if (profileError(profile) !== "") {
      return undefined;
    }
    const o = profile.options;
    const parts = [
      profile.name,
      profile.site,
      profile.login,
      String(o.length),
      o.counter,
      o.lowercase ? "1" : "0",
      o.uppercase ? "1" : "0",
      o.digits ? "1" : "0",
      o.symbols ? "1" : "0",
      o.exclude
    ];
    text += parts[0];
    for (let column = 1; column < parts.length; column++) {
      text += "\t" + parts[column];
    }
    text += "\n";
  }
  return documents.writeIf(profileName, text, version);
}
