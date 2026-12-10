import { parseJson } from "ziran";
import { hmacSha1, hmacSha256, hmacSha512 } from "ziran/crypto-module/hmac";
import { sha256 } from "ziran/crypto-module/sha256";
import { isObject } from "ziran/json/json";

export function authCrypto(raw: string): string | undefined {
  if (raw.length > 6200) {
    return undefined;
  }
  const parsed = parseJson(raw);
  if (!parsed.ok || !isObject(parsed.value)) {
    return undefined;
  }
  const { op, link, key, counter, algorithm } = parsed.value;
  if (op === "record-id" && typeof link === "string" && link.length < 1024) {
    return sha256(link).slice(0, 32);
  }
  if (
    op !== "hmac" ||
    !Array.isArray(key) ||
    key.length < 10 ||
    key.length > 128 ||
    !Array.isArray(counter) ||
    counter.length !== 8
  ) {
    return undefined;
  }
  const bytes = key as number[];
  const movingFactor = counter as number[];
  const digest =
    algorithm === "SHA1"
      ? hmacSha1(bytes, movingFactor)
      : algorithm === "SHA256"
        ? hmacSha256(bytes, movingFactor)
        : algorithm === "SHA512"
          ? hmacSha512(bytes, movingFactor)
          : undefined;
  return digest === undefined ? undefined : JSON.stringify(digest);
}
