// Offline. Run with WERK_SYNC_SERVER=https://relay.invalid and synthetic stores.
import { print, randomId } from "ziran";
import { createKeys } from "ziran/mesh/keys";
import type { Transport } from "ziran/mesh/login";
import { env } from "ziran/process/process";
import type { RemovableDocuments } from "ziran/storage/client";
import { accountStore } from "waozi/entity/local-account";
import { relayPairing } from "waozi/entity/pairing";
import type { PairingOperation } from "waozi/entity/pairing";
import { meshDeviceFile } from "../host/account-storage";
import { accountKeys } from "../host/legacy-identity";
import { selectSyncAccount } from "../host/sync-account";
import { syncLink } from "../host/sync-link";

function check(ok: boolean, label: string) {
  if (!ok) throw new Error(label);
}

function memory(): RemovableDocuments {
  const files: Record<string, string> = {};
  const done = { done: () => true, failed: () => false, conflict: () => false };
  return {
    ready: () => true, failed: () => false,
    read: (name) => ({ ok: true, missing: files[name] === undefined, text: files[name] ?? "" }),
    write: (name, text) => { files[name] = text; return done; },
    writeIf: (name, text, expected) => {
      if (expected.missing ? files[name] !== undefined : expected.text !== files[name]) return undefined;
      files[name] = text;
      return done;
    },
    remove: () => undefined, removeIf: () => undefined
  };
}

const origin = "https://relay.invalid";
check(env("WERK_SYNC_SERVER") === origin, "Set WERK_SYNC_SERVER=https://relay.invalid");
const relay = relayPairing();
function exercise(show: boolean, send: boolean, mode: string) {
  const generated = createKeys(accountKeys);
  if (!generated.ok) throw new Error("key generation");
  const keys = generated.keys;
  const context = JSON.stringify({ werkzeug_vault: randomId() + randomId() });
  const local = memory(), remote = memory();
  const store = accountStore(local, accountKeys), other = accountStore(remote, accountKeys);
  check(!selectSyncAccount(send ? store : other, send ? local : remote, { keys, context }, origin, false), "seed");
  let time = 0, requests = 0, closed = 0, drained = 0;
  const slots: Record<string, string> = {};
  const network: Transport = {
    start: (request) => {
      requests++;
      check(request.url.startsWith(origin + "/api/v1/link/") && request.localOnly === false, "bound relay");
      const message = JSON.parse(request.body) as { slot: string; data: string };
      if (request.url.endsWith("/close")) {
        closed++;
        return { state: "started", id: closed };
      }
      if (request.url.endsWith("/put")) slots[message.slot] = message.data;
      const data = slots[message.slot];
      return { state: "done", status: data ? 200 : 404, body: JSON.stringify({ data }), headers: [], etag: "" };
    },
    poll: () => { drained++; return { state: "done", status: 200, body: "{}", headers: [], etag: "" }; },
    cancel: () => ({ state: "cancelled" })
  };
  function peer(code: string): PairingOperation {
    const bound = relay.bound(origin, network);
    if (!bound) throw new Error("origin");
    return relay.start({ mode: show ? "scan" : "show", code, origin, store: other,
      keys: accountKeys, now: () => time, current: () => true }, bound);
  }
  let partner: PairingOperation | undefined;
  let code = "", output = "", approvals = 0, replacement = "";
  if (!show) {
    partner = peer("");
    code = partner.snapshot().code;
  }
  if (mode === "wrong-node") code = code.replace(origin, "https://other.invalid");
  if (mode === "legacy") code = "abcd-0123-WXYZ";
  const before = requests;
  const error = syncLink(store, local, show ? "show" : "join", mode === "stdin" ? "" : code, (line) => {
    output += line + "\n";
    if (line.startsWith("inbe-link:")) partner = peer(line);
  }, {
    transport: network, seconds: () => time,
    line: mode === "pipe" ? undefined : () => {
      if (mode === "stdin" && !approvals++) return code;
      if (mode === "selected") {
        const next = createKeys(accountKeys);
        if (!next.ok) throw new Error("replacement keys");
        replacement = next.keys.accountId;
        check(!selectSyncAccount(store, local, { keys: next.keys, context }, origin, false), "concurrent selection");
      }
      if (mode === "changed") local.write(meshDeviceFile, "changed");
      return mode === "cancel" ? "no" : "yes";
    },
    wait: () => {
      time += mode === "expire" ? 600 : 1;
      if (!partner) throw new Error("no peer");
      const state = partner.poll();
      if (state.state === "confirmation-ready") partner.confirm();
    }
  });
  check(!output.includes(keys.privateKey) && !output.includes(context), "secret in console");
  const target = send ? other : store;
  if (mode === "legacy") {
    const selected = store.read();
    check(error.includes("legacy link code") && requests === before && selected.ok &&
      !selected.keys && local.read(meshDeviceFile).missing, "legacy code refused before transfer");
    return;
  }
  if (mode === "selected") {
    const latest = store.read();
    check(error.includes("changed") && latest.ok && latest.keys?.accountId === replacement, "preserve concurrent account");
    return;
  }
  if (mode === "wrong-node" || mode === "cancel" || mode === "changed" || mode === "expire") {
    const result = target.read();
    check(!!error && result.ok && !result.keys && (!send || !slots.response), mode);
    if (mode === "wrong-node") check(requests === before, "untrusted origin contacted");
    if (mode === "cancel") check(closed > 0 && drained === closed, "close drained");
    return;
  }
  if (error) throw new Error(error);
  if (!partner) throw new Error("missing peer");
  if (show === send) {
    const digits = partner.snapshot().comparison;
    check(digits.length === 6 && output.includes(digits), "same comparison");
  }
  if (send) {
    for (let i = 0; i < 10; i++) {
      time++;
      if (partner.poll().state === "received") partner.confirm();
    }
  } else check(drained === 1 && local.read(meshDeviceFile).text.includes(origin), "saved device and closed");
  const selected = target.read();
  check(selected.ok && selected.keys?.accountId === keys.accountId && selected.context === context, "received account and vault");
}
for (const show of [true, false]) {
  for (const send of [true, false]) exercise(show, send, "ok");
}
exercise(false, false, "stdin");
exercise(false, false, "selected");
if (env("WERK_LINK_TEST_PIPE") === "1") exercise(false, false, "pipe");
exercise(false, false, "legacy");
exercise(false, false, "wrong-node");
exercise(false, false, "cancel");
exercise(true, true, "cancel");
exercise(true, true, "changed");
exercise(false, false, "changed");
exercise(true, true, "expire");
print("PASS offline link directions, comparison, explicit approval, cancellation, node, device and expiry guards");
