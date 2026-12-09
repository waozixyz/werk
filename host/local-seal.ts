import { decodeHex, encodeHex } from "../../../../modules/bytes/hex";
import { open, seal } from "../../../../modules/crypto/xchacha20-poly1305";
import { decodeUtf8, encodeUtf8 } from "../../../../modules/text/utf8";

const marker = "werkzeug-sealed-v1\n";
const context = "werkzeug-local-v1\n";
const maxPlain = 360448;
const nonceSize = 24;
const macSize = 16;

export function isLocalSeal(text: string): boolean {
  return text.slice(0, marker.length) === marker;
}

function associatedData(purpose: string): number[] | undefined {
  const bytes = encodeUtf8(context + purpose);
  return bytes.length < 128 && !purpose.includes("\u0000") ? bytes : undefined;
}

function clear(bytes: number[]) {
  for (let at = 0; at < bytes.length; at++) {
    bytes[at] = 0;
  }
}

export function sealLocalText(
  key: number[],
  nonce: number[],
  purpose: string,
  text: string
): string | undefined {
  const aad = associatedData(purpose);
  if (aad === undefined || text.length > maxPlain) {
    return undefined;
  }
  const data = encodeUtf8(text);
  const encrypted = data.length <= maxPlain ? seal(key, nonce, data, aad) : undefined;
  clear(data);
  return encrypted === undefined
    ? undefined
    : marker + encodeHex(nonce) + encodeHex(encrypted) + "\n";
}

export function openLocalText(
  key: number[],
  purpose: string,
  text: string
): string | undefined {
  const aad = associatedData(purpose);
  if (aad === undefined || !isLocalSeal(text) || text.length > 721088) {
    return undefined;
  }
  let end = text.length;
  while (
    end > marker.length &&
    (text.charAt(end - 1) === "\n" || text.charAt(end - 1) === "\r")
  ) {
    end--;
  }
  const boundary = marker.length + 2 * nonceSize;
  if (end < boundary + 2 * macSize || end > boundary + 2 * (macSize + maxPlain)) {
    return undefined;
  }
  const nonce = decodeHex(text.slice(marker.length, boundary));
  const ciphertext = decodeHex(text.slice(boundary, end));
  if (nonce === undefined || ciphertext === undefined) {
    return undefined;
  }
  const data = open(key, nonce, ciphertext, aad);
  if (data === undefined) {
    return undefined;
  }
  const value = decodeUtf8(data);
  clear(data);
  return value;
}
