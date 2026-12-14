import { parseJson, print } from "ziran";
import { modes } from "ziran/app/protocol";
import { openEmbedded } from "ziran/embedded-app/embedded";
import type { EmbeddedApp, EmbeddedBroker } from "ziran/embedded-app/embedded";
import { isObject } from "ziran/json/json";
import { privateDocuments } from "ziran/private-storage/scope";
import { readInput, readText, writeError } from "ziran/process/process";
import { decodeFile } from "ziran/qr/qr";
import auth from "../build/auth.zx.bin";
import { authCrypto } from "./auth-crypto";
import { toolBroker } from "./broker";
import { dataTree } from "./data";
import { identity } from "./identity";
import { localKey } from "./local-key";
import { recordsService } from "./record-service";
import { validRecordId } from "./record-table";

const usage =
  "Usage: werk auth list            Auth's accounts as JSON, without secrets\n" +
  "       werk auth code ID         the current code and the seconds it stays valid\n" +
  "       werk auth import [FILE]   otpauth links, Google Authenticator export links\n" +
  "                                 or QR images, or Aegis's unencrypted JSON;\n" +
  "                                 standard input without FILE\n" +
  "       werk auth rename ID SERVICE ACCOUNT\n" +
  "       werk auth sites ID [WEBSITE ...]\n" +
  "       werk auth remove ID\n";
const inputLimit = 10485760;
const waitLimit = 30000;
const imageError = "\u0000image";

function fail(text: string): number {
  writeError("werk: " + text + "\n");
  return 1;
}

function misuse(): number {
  writeError(usage);
  return 2;
}

function exportText(path: string): string | undefined {
  if (path === "" || path === "-") {
    return readInput(inputLimit);
  }
  const text = readText(path, inputLimit);
  if (text === null || text === undefined) {
    return undefined;
  }
  if (text.startsWith("\uFFFDPNG") || text.startsWith("\uFFFD\uFFFD")) {
    const decoded = decodeFile(path, inputLimit);
    return decoded.ok ? decoded.text : imageError;
  }
  return text;
}

function ask(
  app: EmbeddedApp,
  request: Record<string, unknown>
): Record<string, unknown> {
  const raw = app.command(
    JSON.stringify({
      mode: modes.command,
      command: JSON.stringify({ headless: request })
    })
  );
  const message = raw === undefined ? undefined : parseJson(raw);
  if (message !== undefined && message.ok && isObject(message.value)) {
    const reply = message.value.reply;
    const outcome = typeof reply === "string" ? parseJson(reply) : undefined;
    if (outcome !== undefined && outcome.ok && isObject(outcome.value)) {
      return outcome.value;
    }
  }
  return { state: "error" };
}

function run(request: Record<string, unknown>): number {
  const key = localKey();
  const account = identity(key);
  const records = recordsService(account.records, "auth", key);
  const broker: EmbeddedBroker = (name, raw) => {
    if (name === "werkzeug-records") {
      return account.status() === "done" ? records(raw) : '{"state":"pending"}';
    }
    return name === "auth-crypto" ? authCrypto(raw) : undefined;
  };
  const app = openEmbedded(
    auth,
    toolBroker(privateDocuments(dataTree, ["apps", "auth"]), broker)
  );
  if (app === undefined) {
    return fail("Could not open Auth");
  }
  const started = Date.now();
  let code = 1;
  for (;;) {
    account.poll();
    if (account.status() === "failed") {
      code = fail("Could not migrate existing Werkzeug accounts");
      break;
    }
    const outcome = ask(app, request);
    if (outcome.state === "done" && typeof outcome.out === "string") {
      code = typeof outcome.code === "number" ? outcome.code : 1;
      const text = outcome.out;
      if (text.startsWith("werk: ")) {
        writeError(text);
      } else {
        print(text.endsWith("\n") ? text.slice(0, text.length - 1) : text);
      }
      break;
    }
    if (outcome.state !== "pending") {
      code = fail("Could not open the account records");
      break;
    }
    if (Date.now() - started > waitLimit) {
      code = fail("Could not open the account records");
      break;
    }
  }
  app.close();
  return code;
}

export function authCommand(args: string[]): number {
  const action = args.length >= 3 ? args[2] : "";
  if (action === "list" && args.length === 3) {
    return run({ op: "list" });
  }
  if (action === "import" && args.length <= 4) {
    const text = exportText(args.length === 4 ? args[3] : "");
    if (text === undefined) {
      return fail("Could not read the export (at most 10 MiB)");
    }
    if (text === imageError) {
      return fail(
        "Could not read the image; reading QR codes needs GdkPixbuf and ZBar (libzbar0)"
      );
    }
    return run({ op: "import", text });
  }
  if (args.length >= 4) {
    const id = args[3];
    if (!validRecordId(id)) {
      return fail("An id comes from werk auth list");
    }
    if (action === "code" && args.length === 4) {
      return run({ op: "code", id });
    }
    if (
      (action === "remove" && args.length === 4) ||
      action === "rename" ||
      action === "sites"
    ) {
      const rest: string[] = [];
      for (let index = 4; index < args.length; index++) {
        rest.push(args[index]);
      }
      return run({ op: action, id, args: rest });
    }
  }
  return misuse();
}
