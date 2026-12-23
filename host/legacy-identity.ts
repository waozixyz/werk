import { decodeHex, encodeHex } from "ziran/bytes/hex";
import { generate, publicKey, sign, verify } from "ziran/mldsa44/keys";
import { publicId, validate } from "ziran/mesh/keys";
import { nodeOrigin } from "ziran/mesh/origin";
import type { Recovery } from "ziran/mesh/recovery";
import { byteLength } from "ziran/text/utf8";

export const accountKeys = { generate, publicKey, sign, verify };

function fields(text: string, limit: number): Record<string, string> | undefined {
  if (byteLength(text) >= limit || text.includes("\0")) {
    return undefined;
  }
  const lines = text.split("\n");
  const result: Record<string, string> = {};
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const separator = line.indexOf("=");
    if (separator > 0) {
      result["/" + line.slice(0, separator)] = line.slice(separator + 1);
    }
  }
  return result;
}

export interface LegacyAccount {
  recovery: Recovery;
  server: string;
  device: string;
}

export function legacyAccount(text: string): LegacyAccount | undefined {
  const file = fields(text, 12288);
  if (file === undefined) {
    return undefined;
  }
  const server = nodeOrigin(file["/server"] ?? "");
  const client = file["/client"] ?? "";
  const device = decodeHex(file["/device"] ?? "");
  const vault = decodeHex(file["/vault"] ?? "");
  if (
    !server ||
    !client ||
    byteLength(client) >= 40 ||
    device === undefined ||
    vault === undefined ||
    device.length !== 32 ||
    vault.length !== 32
  ) {
    return undefined;
  }
  const publicKey = file["/public"] ?? "";
  const privateKey = file["/private"] ?? "";
  const accountId = publicId(publicKey);
  if (accountId === undefined) {
    return undefined;
  }
  const result = validate({ accountId, publicKey, privateKey }, accountKeys);
  if (!result.ok) {
    return undefined;
  }
  return {
    recovery: {
      keys: result.keys,
      context: JSON.stringify({ werkzeug_vault: encodeHex(vault) })
    },
    server,
    device: JSON.stringify({
      owner: accountId,
      seed: encodeHex(device),
      client,
      server,
      paused: file["/paused"] === "1"
    })
  };
}

interface Profile {
  owner_id: string;
  name: string;
  theme: number;
  accent: number;
  material: boolean;
  picture: number;
  picture_kind: number;
  abstract_picture: number;
  set_picture: number;
  appearance_changed: number;
  app_picture_default?: true;
  nodes: string[];
  preferred: number;
}

function position(values: string[], value: string): number {
  for (let index = 0; index < values.length; index++) {
    if (values[index] === value) {
      return index;
    }
  }
  return -1;
}

function number(value: string | undefined, limit: number, initial: number): number {
  if (value === undefined || value.length === 0 || value.length > 16) {
    return initial;
  }
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code < 48 || code > 57) {
      return initial;
    }
  }
  return Math.min(limit, Number(value));
}

// The nearest of Entity's accents for each accent of the old Werkzeug.
const accents = [0, 1, 3, 6, 15, 2, 7, 5, 12, 11, 8, 13, 4, 14, 5, 10];

/** The old light, dark and color choice as Entity keeps it on this device. */
export function legacyDisplay(text: string): string | undefined {
  const file = fields(text, 4096);
  const theme = number(file?.["/theme_mode"], 2, 0);
  const accent = accents[number(file?.["/accent"], 15, 0)];
  return theme === 0 && accent === 0
    ? undefined
    : JSON.stringify({ theme, accent, text_scale: 100, theme_flags: 0 });
}

export function applyLegacyProfile(
  value: Profile,
  text: string,
  accountNode: string
): boolean {
  const file = fields(text, 4096);
  if (file === undefined) {
    return false;
  }
  const name = file["/name"];
  if (name !== undefined && byteLength(name) <= 40) {
    value.name = name;
  }
  value.theme = number(file["/theme_mode"], 2, value.theme);
  value.accent = number(file["/accent"], 15, value.accent);
  value.material = number(file["/material"], 1, value.material ? 1 : 0) === 1;

  const pictureOwner = file["/picture_owner"] ?? "";
  const picture = number(file["/picture"], 27, 0);
  const pictureKind = number(file["/picture_kind"], 3, 0);
  const chosen = number(
    file["/picture_chosen"],
    1,
    picture !== 0 || pictureKind !== 0 ? 1 : 0
  );
  if ((pictureOwner === "" || pictureOwner === value.owner_id) && chosen === 1) {
    value.picture = picture;
    value.picture_kind = pictureKind === 2 ? 0 : pictureKind;
    value.abstract_picture = number(file["/abstract_picture"], 2, 0);
    value.set_picture = number(file["/set_picture"], 47, 0);
    value.appearance_changed = number(file["/appearance_changed"], 9007199254740991, 0);
    value.app_picture_default = undefined;
  }

  const nodes: string[] = [];
  const preferred = accountNode !== "" ? accountNode : nodeOrigin(file["/node"] ?? "");
  for (let index = 0; index < 8; index++) {
    const node = nodeOrigin(file["/node_" + index] ?? "");
    if (node && position(nodes, node) < 0) {
      nodes.push(node);
    }
  }
  let selected = position(nodes, preferred);
  if (preferred && selected < 0) {
    selected = Math.min(nodes.length, 7);
    nodes[selected] = preferred;
  }
  if (nodes.length > 0) {
    value.nodes = nodes;
    value.preferred = Math.max(0, selected);
  }
  return true;
}
