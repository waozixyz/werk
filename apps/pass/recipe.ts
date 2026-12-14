import { byteLength, encodeUtf8 } from "ziran/text/utf8";

export interface PassOptions {
  length: number;
  counter: string;
  lowercase: boolean;
  uppercase: boolean;
  digits: boolean;
  symbols: boolean;
  exclude: string;
}

export function defaultOptions(): PassOptions {
  return {
    length: 16,
    counter: "1",
    lowercase: true,
    uppercase: true,
    digits: true,
    symbols: true,
    exclude: ""
  };
}

const saltLimit = 508;
const hex = "0123456789abcdef";
const sets = [
  "abcdefghijklmnopqrstuvwxyz",
  "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  "0123456789",
  "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~"
];
const names = ["lowercase", "uppercase", "digits", "symbols"];

// Long division keeps all 64 counter bits without rounding through a Number.
function counterHex(counter: string): string | undefined {
  const nibbles: number[] = [];
  if (counter.length === 0 || counter.length > 20) {
    return undefined;
  }
  for (let at = 0; at < counter.length; at++) {
    let carry = counter.charCodeAt(at) - 48;
    if (carry < 0 || carry > 9) {
      return undefined;
    }
    for (let i = 0; i < nibbles.length; i++) {
      const total = nibbles[i] * 10 + carry;
      nibbles[i] = total % 16;
      carry = Math.floor(total / 16);
    }
    if (carry !== 0) {
      nibbles.push(carry);
    }
  }
  if (nibbles.length > 16) {
    return undefined;
  }
  let formatted = "";
  for (let i = nibbles.length - 1; i >= 0; i--) {
    formatted += hex[nibbles[i]];
  }
  return formatted === "" ? "0" : formatted;
}

export interface Recipe {
  salt: number[];
  length: number;
  alphabet: string;
  classes: string[];
}

export function recipe(
  site: string,
  login: string,
  options: PassOptions
): Recipe | string {
  const length = options.length;
  if (!(length >= 5 && length <= 35 && Math.floor(length) === length)) {
    return "password length must be between 5 and 35";
  }
  const enabled = [
    options.lowercase,
    options.uppercase,
    options.digits,
    options.symbols
  ];
  const classes: string[] = [];
  let alphabet = "";
  for (let i = 0; i < sets.length; i++) {
    if (enabled[i]) {
      let filtered = "";
      for (let j = 0; j < sets[i].length; j++) {
        const character = sets[i][j];
        if (!options.exclude.includes(character)) {
          filtered += character;
        }
      }
      if (filtered === "") {
        return "enabled " + names[i] + " character class is empty after exclusions";
      }
      classes.push(filtered);
      alphabet += filtered;
    }
  }
  if (classes.length === 0) {
    return "at least one character class must be enabled";
  }
  const siteLength = byteLength(site);
  if (siteLength >= 640) {
    return "site name is too long";
  }
  if (siteLength + byteLength(login) + 16 > 640) {
    return "login is too long";
  }
  const counter = counterHex(options.counter);
  if (counter === undefined) {
    return "counter must be an unsigned 64-bit integer";
  }
  // Existing vaults depend on the first 508 bytes, including a partial UTF-8 character.
  const parts = [encodeUtf8(site), encodeUtf8(login), encodeUtf8(counter)];
  const salt: number[] = [];
  for (let part = 0; part < parts.length && salt.length < saltLimit; part++) {
    const bytes = parts[part];
    for (let i = 0; i < bytes.length && salt.length < saltLimit; i++) {
      salt.push(bytes[i]);
    }
  }
  return { salt, length, alphabet, classes };
}

function take(entropy: number[], divisor: number): number {
  let remainder = 0;
  for (let i = 0; i < entropy.length; i++) {
    const current = remainder * 256 + entropy[i];
    entropy[i] = Math.floor(current / divisor);
    remainder = current % divisor;
  }
  return remainder;
}

export function render(current: Recipe, entropy: number[]): string {
  const { alphabet, classes, length } = current;
  let generated = "";
  for (let i = 0; i < length - classes.length; i++) {
    generated += alphabet[take(entropy, alphabet.length)];
  }
  const required: string[] = [];
  for (let i = 0; i < classes.length; i++) {
    const characters = classes[i];
    required.push(characters[take(entropy, characters.length)]);
  }
  for (let i = 0; i < required.length; i++) {
    const position = take(entropy, generated.length);
    generated = generated.slice(0, position) + required[i] + generated.slice(position);
  }
  return generated;
}

export function clear(bytes: number[]): void {
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = 0;
  }
}
