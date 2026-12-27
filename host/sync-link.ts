import { parseJson } from "ziran";
import { start, poll, cancel } from "ziran/http/text";
import { isObject } from "ziran/json/json";
import type { Transport } from "ziran/mesh/login";
import { readInto, sleep } from "ziran/process/process";
import type { RemovableDocuments } from "ziran/storage/client";
import { monotonicMilliseconds } from "ziran/time/time";
import type { AccountStore } from "waozi/entity/local-account";
import { relayPairing } from "waozi/entity/pairing";
import { meshDeviceFile } from "./account-storage";
import { accountKeys } from "./legacy-identity";
import { selectSyncAccount, syncOrigin } from "./sync-account";

// Read exactly one ASCII line. A pasted code must not consume the approval.
function inputLine(): string {
  const byte = new Uint8Array(1);
  let line = "";
  try {
    while (readInto(0, byte, 0, 1)) {
      if (byte[0] === 10) break;
      if (line.length >= 641 || byte[0] > 127) return "";
      line += String.fromCharCode(byte[0]);
    }
  } catch {
    return "";
  }
  return line.trim();
}

interface LinkIO {
  transport: Transport;
  line?: () => string;
  seconds: () => number;
  wait: () => void;
}

export function syncLink(
  store: AccountStore, account: RemovableDocuments, action: string, code: string,
  say: (line: string) => void,
  io: LinkIO = {
    transport: { start, poll, cancel },
    seconds: () => monotonicMilliseconds() / 1000, wait: () => sleep(100)
  }
): string {
  const line = io.line ?? inputLine;
  const show = action === "show";
  if (show ? !!code : action !== "join") return "Use werk sync show or werk sync join [CODE]";
  const initial = store.read();
  const device = account.read(meshDeviceFile);
  if (!initial.ok || !device.ok) return "Could not read the account";
  if (initial.locked) return "Unlock the account first";
  const owner = initial.keys?.accountId ?? "";
  const context = initial.context;
  const revision = store.version(owner);
  let server = "";
  if (owner) {
    const settings = parseJson(device.text).value;
    if (device.missing || !isObject(settings) || settings.owner !== owner ||
        typeof settings.server !== "string" || store.local(owner) || store.temporary(owner) !== false) {
      return "Sign in to a sync account first";
    }
    server = settings.server;
  } else {
    if (!device.missing) return "This device already has sync settings";
    server = syncOrigin(store);
  }
  const relay = relayPairing();
  // Entity starts a final asynchronous mailbox close on receipt or cancel.
  // Drain it before confirming receipt or exiting the headless process.
  let closing = false;
  const transport = relay.bound(server, {
    start: (request) => {
      const result = io.transport.start(request);
      closing = request.url.endsWith("/close") && result.state === "started";
      return result;
    },
    poll: (id) => {
      const result = io.transport.poll(id);
      if (result.state !== "pending") closing = false;
      return result;
    },
    cancel: (id) => {
      closing = false;
      return io.transport.cancel(id);
    }
  });
  if (!transport) return "Choose a valid node first";
  if (!show) {
    if (!code) {
      say("Enter the link code from the other device:");
      code = line();
    }
    if (!code) return "Pairing cancelled";
    const parsed = relay.parse(code);
    if (!parsed) {
      // 0.4.7 used a different mailbox protocol. Never send a short code
      // to an Entity relay or treat it as confirmation of a new pairing.
      let short = "";
      for (let i = 0; i < code.length; i++) {
        const ch = code.charAt(i);
        if (ch !== " " && ch !== "-") short += ch;
      }
      const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTVWXYZ";
      let legacy = short.length === 12;
      for (let i = 0; legacy && i < short.length; i++) {
        legacy = alphabet.includes(short.charAt(i).toUpperCase());
      }
      return legacy
        ? "This is a legacy link code. Update the other device and run werk sync show there for a new link."
        : "Invalid link code";
    }
    if (parsed.server !== server) return "The link code is for another node";
    if (parsed.sends === !!owner) return owner ? "This device already has an account" : "One device must have an account";
  }
  function current(): boolean {
    const selected = store.read();
    const saved = account.read(meshDeviceFile);
    return selected.ok && !selected.locked && (selected.keys?.accountId ?? "") === owner &&
      selected.context === context && store.version(owner) === revision &&
      saved.ok && saved.missing === device.missing && saved.text === device.text &&
      (owner ? !store.local(owner) && store.temporary(owner) === false : syncOrigin(store) === server);
  }
  let saveError = "";
  const operation = relay.start({
    mode: show ? "show" : "scan", origin: server, code, store, keys: accountKeys,
    now: io.seconds, current,
    deliver: (recovery) => {
      if (owner || !current()) return false;
      saveError = selectSyncAccount(store, account, recovery, server, false);
      return !saveError;
    }
  }, transport);
  let snapshot = operation.snapshot();
  if (show && snapshot.code) {
    say("Enter this code only on your other device:");
    say(snapshot.code);
  }
  let compared = false;
  for (;;) {
    if (snapshot.state === "error") {
      if (saveError) return saveError;
      if (snapshot.error === "expired") return "Link code expired";
      if (snapshot.error === "account-changed") return "Account changed, try again";
      return "Could not pair the devices";
    }
    if (closing) {
      io.wait();
      snapshot = operation.poll();
      continue;
    }
    if (snapshot.state === "cancelled") return "Pairing cancelled";
    if (snapshot.state === "completed") {
      say(owner ? "Account sent. Finish pairing on the other device." : "Signed in on this device");
      return "";
    }
    if (!compared && snapshot.comparison) {
      say("Compare these digits on both devices: " + snapshot.comparison);
      compared = true;
    }
    if (snapshot.state === "confirmation-ready" || snapshot.state === "received") {
      const choice = owner ? "send your account to the other device" : "import this account and sync with " + server;
      say((compared ? "Only if the digits match" : "Only if you trust the other device and its code") +
        ", type yes to " + choice + ". Anything else cancels.");
      if (line() !== "yes") {
        snapshot = operation.cancel();
        continue;
      }
      snapshot = operation.confirm();
    } else {
      io.wait();
      snapshot = operation.poll();
    }
  }
}
