import { parseJson, print } from "ziran";
import { copyDetached } from "ziran/clipboard/clipboard";
import { openSslDecrypt } from "ziran/crypto/openssl";
import { poll, start } from "ziran/crypto/pbkdf2";
import { isObject } from "ziran/json/json";
import {
  argv,
  env,
  envExact,
  exit,
  readSecret,
  readText,
  writeError
} from "ziran/process/process";
import { byteLength, encodeUtf8 } from "ziran/text/utf8";
import { clear, defaultOptions, recipe, render } from "./recipe";
import type { PassOptions } from "./recipe";
import { version } from "../../version";

const usage =
  "Usage: pass [OPTIONS] SITE LOGIN [MASTER_PASSWORD]\n" +
  "       pass [OPTIONS] PROFILE SITE\n" +
  "\n" +
  "Derive a site-specific password.\n" +
  "\n" +
  "Options:\n" +
  "  -L, --length N          password length (default 16, min 5, max 35)\n" +
  "  -C, --counter N         generation counter (default 1)\n" +
  "  -l, --lowercase         include lowercase letters\n" +
  "  -u, --uppercase         include uppercase letters\n" +
  "  -d, --digits            include digits\n" +
  "  -s, --symbols           include symbols\n" +
  "      --no-lowercase      exclude lowercase letters\n" +
  "      --no-uppercase      exclude uppercase letters\n" +
  "      --no-digits         exclude digits\n" +
  "      --no-symbols        exclude symbols\n" +
  "      --exclude CHARS     remove characters from all enabled classes\n" +
  "  -p, --prompt            read the master password from stdin\n" +
  "  -P, --profile NAME      use a saved login and generation settings\n" +
  "      --vault PATH        unlock an OpenSSL-encrypted master password\n" +
  "      --clear-after TIME  release copied password after e.g. 90s\n" +
  "  -c, --copy              copy the result to the X11 clipboard\n" +
  "      --no-copy           print instead of copying\n" +
  "  -v, --version           show version\n" +
  "  -h, --help              show this help";

const lengthFlag = 1;
const counterFlag = 2;
const lowercaseFlag = 4;
const uppercaseFlag = 8;
const digitsFlag = 16;
const symbolsFlag = 32;
const excludeFlag = 64;
const secretLimit = 1023;
const largest = "9223372036854775807";

interface Integer {
  negative: boolean;
  digits: string;
}

function integer(text: string): Integer | undefined {
  let at = 0;
  const negative = text.startsWith("-");
  if (negative || text.startsWith("+")) {
    at = 1;
  }
  if (at === text.length) {
    return undefined;
  }
  let digits = "";
  while (at < text.length) {
    const code = text.charCodeAt(at);
    if (code < 48 || code > 57) {
      return undefined;
    }
    if (digits !== "" || code !== 48) {
      digits += text[at];
    }
    at++;
  }
  if (
    digits.length > largest.length ||
    (digits.length === largest.length && digits > largest)
  ) {
    return undefined;
  }
  return { negative, digits: digits === "" ? "0" : digits };
}

function failure(message: string): number {
  writeError("pass: " + message + "\n");
  return 2;
}

function misuse(): number {
  writeError(usage + "\n");
  return 2;
}

function jsonNumberEnd(text: string, from: number): number {
  let at = from;
  if (text[at] === "-") {
    at++;
  }
  const first = at;
  while (at < text.length && text.charCodeAt(at) >= 48 && text.charCodeAt(at) <= 57) {
    at++;
  }
  if (at === first || (text[first] === "0" && at - first > 1)) {
    return -1;
  }
  if (text[at] === ".") {
    const fraction = ++at;
    while (at < text.length && text.charCodeAt(at) >= 48 && text.charCodeAt(at) <= 57) {
      at++;
    }
    if (at === fraction) {
      return -1;
    }
  }
  if (text[at] === "e" || text[at] === "E") {
    at++;
    if (text[at] === "+" || text[at] === "-") {
      at++;
    }
    const exponent = at;
    while (at < text.length && text.charCodeAt(at) >= 48 && text.charCodeAt(at) <= 57) {
      at++;
    }
    if (at === exponent) {
      return -1;
    }
  }
  return at;
}

export function durationMilliseconds(value: string): number {
  if (value === "0") {
    return 0;
  }
  let at = 0;
  let total = 0;
  while (at < value.length) {
    const end = jsonNumberEnd(value, at);
    if (end < 0) {
      return -1;
    }
    const amount = Number(value.slice(at, end));
    if (amount < 0) {
      return -1;
    }
    at = end;
    let scale = 0;
    if (value.slice(at, at + 2) === "ms") {
      scale = 1;
      at += 2;
    } else if (value[at] === "s") {
      scale = 1000;
      at++;
    } else if (value[at] === "m") {
      scale = 60000;
      at++;
    } else if (value[at] === "h") {
      scale = 3600000;
      at++;
    } else {
      return -1;
    }
    total += amount * scale;
    if (total > 2147483647) {
      return -1;
    }
  }
  return at === 0 ? -1 : Math.floor(total);
}

function expandHome(path: string): string | undefined {
  if (path === "~" || path.startsWith("~/")) {
    const home = env("HOME");
    return home === null || home === "" ? undefined : home + path.slice(1);
  }
  return path;
}

interface Profile {
  valid: boolean;
  found: boolean;
  login: string;
  vault: string;
  exclude: string;
  copy: boolean;
  clearMs: number;
}

function text(
  object: Record<string, unknown>,
  name: string,
  current: string
): string | undefined {
  const value = object[name];
  if (value === undefined || value === null) {
    return current;
  }
  return typeof value === "string" ? value : undefined;
}

function flag(
  object: Record<string, unknown>,
  name: string,
  current: boolean
): boolean | undefined {
  const value = object[name];
  if (value === undefined || value === null) {
    return current;
  }
  return typeof value === "boolean" ? value : undefined;
}

function defaults(object: Record<string, unknown>, result: Profile): boolean {
  const vault = text(object, "vault", result.vault);
  const copy = flag(object, "copy", result.copy);
  const duration = text(object, "clear_after", "");
  if (vault === undefined || copy === undefined || duration === undefined) {
    return false;
  }
  result.vault = vault;
  result.copy = copy;
  if (duration !== "") {
    result.clearMs = durationMilliseconds(duration);
    if (result.clearMs < 0) {
      return false;
    }
  }
  return true;
}

function profileDocument(): string | null | undefined {
  const base = env("XDG_CONFIG_HOME");
  let folder: string;
  if (base !== null && base !== "") {
    folder = base;
  } else {
    const home = env("HOME");
    if (home === null || home === "") {
      return null;
    }
    folder = home + "/.config";
  }
  return readText(folder + "/pass/profiles.json", 65535);
}

function loadProfile(
  name: string,
  required: boolean,
  options: PassOptions,
  explicit: number
): Profile {
  const result: Profile = {
    valid: false,
    found: false,
    login: "",
    vault: "",
    exclude: "",
    copy: false,
    clearMs: 0
  };
  const document = profileDocument();
  if (document === undefined) {
    return result;
  }
  if (document === null) {
    result.valid = !required;
    return result;
  }
  const parsed = parseJson(document);
  if (!parsed.ok || !isObject(parsed.value)) {
    return result;
  }
  const top = parsed.value;
  if (!defaults(top, result)) {
    return result;
  }
  const profiles = top.profiles;
  const profile = name !== "" && isObject(profiles) ? profiles[name] : undefined;
  if (profile === undefined) {
    result.valid = !required;
    return result;
  }
  if (!isObject(profile)) {
    return result;
  }
  const login = text(profile, "login", "");
  if (login === undefined || login === "" || !defaults(profile, result)) {
    return result;
  }
  result.login = login;
  const numbers = ["length", "counter"];
  for (let i = 0; i < numbers.length; i++) {
    const value = profile[numbers[i]];
    if (value !== undefined && value !== null) {
      if (typeof value !== "number" || Math.floor(value) !== value || value < 0) {
        return result;
      }
      if (i === 0 && value > 2147483647) {
        return result;
      }
      if (value > 0 && (explicit & (1 << i)) === 0) {
        if (i === 0) {
          options.length = value;
        } else {
          options.counter = String(value);
        }
      }
    }
  }
  if ((explicit & lowercaseFlag) === 0) {
    const value = flag(profile, "lowercase", options.lowercase);
    if (value === undefined) {
      return result;
    }
    options.lowercase = value;
  }
  if ((explicit & uppercaseFlag) === 0) {
    const value = flag(profile, "uppercase", options.uppercase);
    if (value === undefined) {
      return result;
    }
    options.uppercase = value;
  }
  if ((explicit & digitsFlag) === 0) {
    const value = flag(profile, "digits", options.digits);
    if (value === undefined) {
      return result;
    }
    options.digits = value;
  }
  if ((explicit & symbolsFlag) === 0) {
    const value = flag(profile, "symbols", options.symbols);
    if (value === undefined) {
      return result;
    }
    options.symbols = value;
  }
  const exclude = text(profile, "exclude", "");
  if (exclude === undefined) {
    return result;
  }
  result.exclude = exclude;
  result.found = true;
  result.valid = true;
  return result;
}

function isSpace(code: number): boolean {
  return code === 32 || (code >= 9 && code <= 13);
}

function unlockVault(path: string): string | undefined {
  const expanded = expandHome(path);
  if (expanded === undefined) {
    return undefined;
  }
  const passphrase = readSecret("Vault passphrase: ");
  if (passphrase === null) {
    return undefined;
  }
  const raw = readText(expanded, 16777216);
  if (raw === null || raw === undefined) {
    return undefined;
  }
  let encoded = "";
  for (let i = 0; i < raw.length; i++) {
    if (!isSpace(raw.charCodeAt(i))) {
      encoded += raw[i];
      if (encoded.length > 59999) {
        return undefined;
      }
    }
  }
  const plain = openSslDecrypt(encoded, passphrase, 100000);
  if (plain === undefined || byteLength(plain) >= secretLimit) {
    return undefined;
  }
  let end = plain.length;
  while (end > 0 && plain[end - 1] === "\n") {
    end--;
  }
  return plain.slice(0, end);
}

function derive(master: string, salt: number[]): number[] | undefined {
  const password = encodeUtf8(master);
  let result = start(password, salt, 100000, 32);
  clear(password);
  if (result.state !== "started") {
    return undefined;
  }
  const id = result.id;
  result = poll(id);
  while (result.state === "pending") {
    result = poll(id);
  }
  return result.state === "done" && result.bytes.length === 32
    ? result.bytes
    : undefined;
}

function run(args: string[]): number {
  const options = defaultOptions();
  let prompt = false;
  let copy = false;
  let noCopy = false;
  let showVersion = false;
  let profileName = "";
  let vaultPath = "";
  let clearAfter = "";
  let explicit = 0;
  const positional: string[] = [];
  for (let index = 1; index < args.length; index++) {
    const arg = args[index];
    if (arg === "-h" || arg === "--help") {
      print(usage);
      return 0;
    }
    if (arg === "-v" || arg === "--version") {
      showVersion = true;
    } else if (
      arg === "-L" ||
      arg === "--length" ||
      arg === "-C" ||
      arg === "--counter" ||
      arg === "--exclude" ||
      arg === "-P" ||
      arg === "--profile" ||
      arg === "--vault" ||
      arg === "--clear-after"
    ) {
      if (index + 1 >= args.length) {
        writeError("pass: " + arg + " requires a value\n");
        return misuse();
      }
      const value = args[++index];
      if (arg === "--exclude") {
        options.exclude = value;
        explicit |= excludeFlag;
      } else if (arg === "-P" || arg === "--profile") {
        profileName = value;
      } else if (arg === "--vault") {
        vaultPath = value;
      } else if (arg === "--clear-after") {
        clearAfter = value;
      } else {
        const number = integer(value);
        if (number === undefined) {
          return misuse();
        }
        if (arg === "-L" || arg === "--length") {
          if (number.digits.length > 10 || Number(number.digits) > 2147483647) {
            return misuse();
          }
          options.length = number.negative
            ? -Number(number.digits)
            : Number(number.digits);
          explicit |= lengthFlag;
        } else {
          options.counter = number.negative ? "0" : number.digits;
          explicit |= counterFlag;
        }
      }
    } else if (arg === "-l" || arg === "--lowercase") {
      options.lowercase = true;
      explicit |= lowercaseFlag;
    } else if (arg === "-u" || arg === "--uppercase") {
      options.uppercase = true;
      explicit |= uppercaseFlag;
    } else if (arg === "-d" || arg === "--digits") {
      options.digits = true;
      explicit |= digitsFlag;
    } else if (arg === "-s" || arg === "--symbols") {
      options.symbols = true;
      explicit |= symbolsFlag;
    } else if (arg === "--no-lowercase") {
      options.lowercase = false;
      explicit |= lowercaseFlag;
    } else if (arg === "--no-uppercase") {
      options.uppercase = false;
      explicit |= uppercaseFlag;
    } else if (arg === "--no-digits") {
      options.digits = false;
      explicit |= digitsFlag;
    } else if (arg === "--no-symbols") {
      options.symbols = false;
      explicit |= symbolsFlag;
    } else if (arg === "-p" || arg === "--prompt") {
      prompt = true;
    } else if (arg === "-c" || arg === "--copy") {
      copy = true;
    } else if (arg === "--no-copy") {
      noCopy = true;
    } else if (arg.startsWith("-")) {
      return failure("unknown option");
    } else if (positional.length >= 3) {
      return failure("too many positional arguments");
    } else {
      positional.push(arg);
    }
  }
  if (showVersion) {
    print("pass " + version);
    return 0;
  }
  const count = positional.length;
  if (profileName !== "") {
    if (count !== 1) {
      return failure("expected SITE with --profile");
    }
  } else if (count < 2) {
    return misuse();
  }
  const candidate = profileName === "" && count === 2 ? positional[0] : profileName;
  const profile = loadProfile(candidate, profileName !== "", options, explicit);
  if (!profile.valid) {
    return failure("invalid CLI profiles configuration or unknown profile");
  }
  let site: string;
  let login: string;
  if (profile.found) {
    site = profileName !== "" ? positional[0] : positional[1];
    login = profile.login;
    if ((explicit & excludeFlag) === 0) {
      options.exclude = profile.exclude;
    }
  } else {
    site = positional[0];
    login = positional[1];
  }
  if (!copy) {
    copy = profile.copy;
  }
  let clearMs = profile.clearMs;
  if (clearAfter !== "") {
    clearMs = durationMilliseconds(clearAfter);
    if (clearMs < 0) {
      return failure("invalid --clear-after duration");
    }
  }
  if (vaultPath === "" && !prompt && count !== 3) {
    vaultPath = profile.vault;
  }
  if (vaultPath !== "" && (prompt || count === 3)) {
    return failure("--vault cannot be combined with --prompt or MASTER_PASSWORD");
  }
  if (prompt && count === 3) {
    return failure("MASTER_PASSWORD cannot be supplied together with --prompt");
  }
  let master: string;
  if (count === 3) {
    master = positional[2];
  } else if (vaultPath !== "") {
    const unlocked = unlockVault(vaultPath);
    if (unlocked === undefined) {
      return failure(
        "cannot unlock vault: wrong passphrase, unreadable or corrupted vault"
      );
    }
    master = unlocked;
  } else {
    const environment = envExact("LESSPASS_MASTER_PASSWORD");
    if (!prompt && environment !== null) {
      master = environment;
    } else {
      const typed = readSecret("Master password: ");
      if (typed === null) {
        return failure("missing master password");
      }
      master = typed;
    }
  }
  if (byteLength(master) > secretLimit) {
    return failure("master password is too long");
  }
  const current = recipe(site, login, options);
  if (typeof current === "string") {
    writeError("pass: " + current + "\n");
    return 1;
  }
  const entropy = derive(master, current.salt);
  if (entropy === undefined) {
    writeError("pass: could not derive the password\n");
    return 1;
  }
  const password = render(current, entropy);
  clear(entropy);
  if (copy && !noCopy) {
    if (!copyDetached(password, clearMs)) {
      return failure("clipboard unavailable; use --no-copy");
    }
    writeError("Password copied to the clipboard.\n");
    return 0;
  }
  print(password);
  return 0;
}

exit(run(argv()));
