import { parseJson, randomId } from "ziran";
import { cancel, poll, start } from "ziran/argon2id/derive";
import { encodeHex, isHex } from "ziran/bytes/hex";
import { blake2b } from "ziran/crypto/blake2b";
import { isObject } from "ziran/json/json";
import { createKeys } from "ziran/mesh/keys";
import { nodeOrigin } from "ziran/mesh/origin";
import type { Recovery } from "ziran/mesh/recovery";
import { env, readInput, readSecret, readText, sleep } from "ziran/process/process";
import type { RemovableDocuments } from "ziran/storage/client";
import { encodeUtf8 } from "ziran/text/utf8";
import { openKeyFile } from "waozi/entity/local-account";
import type { AccountStore } from "waozi/entity/local-account";
import { meshDeviceFile } from "./account-storage";
import { accountKeys } from "./legacy-identity";

export function syncOrigin(store: AccountStore): string {
  const override = env("WERK_SYNC_SERVER");
  if (override) return nodeOrigin(override);
  const profile = store.profile("").read();
  return profile.ok ? nodeOrigin(profile.value.nodes[profile.value.preferred]) : "";
}

export function deviceText(owner: string, server: string): string {
  return JSON.stringify({
    owner, server, client: "werkzeug-" + randomId().slice(0, 24),
    seed: randomId() + randomId(), paused: false
  });
}

// A Werkzeug recovery carries its own vault. A plain Mesh key uses the same
// deterministic vault as the former desktop key command on every device.
export function recoveryContext(recovery: Recovery): string | undefined {
  const context = parseJson(recovery.context || "{}").value;
  if (!isObject(context)) return undefined;
  if (context.werkzeug_vault !== undefined) {
    return typeof context.werkzeug_vault === "string" && isHex(context.werkzeug_vault, 64)
      ? recovery.context : undefined;
  }
  const bytes = encodeUtf8("werkzeug-vault-1\n" + recovery.keys.privateKey);
  const vault = blake2b(bytes, 32);
  bytes.fill(0);
  if (!vault) return undefined;
  context.werkzeug_vault = encodeHex(vault);
  vault.fill(0);
  const text = JSON.stringify(context);
  return encodeUtf8(text).length < 128 ? text : undefined;
}

function readKey(path: string): Recovery | string {
  const file = path !== "" && path !== "-";
  const input = file ? readText(path, 17663) : readInput(17663);
  if (!input) return "Could not read the account key";
  const text = input.trimStart();
  const encrypted = text.startsWith("ksync-account-key-v2") ||
    text.startsWith("mesh-account-key-v3") || text.startsWith("waozi-account-backup-v3");
  if (encrypted && !file) return "Give a key with a passphrase as FILE and the passphrase on standard input";
  let password = "";
  if (encrypted) {
    password = readSecret("Account passphrase: ") ?? "";
    if (!password) return "This key has a passphrase; enter it too";
  }
  const operation = openKeyFile(text, password, { start, poll, cancel }, accountKeys);
  const deadline = Date.now() + 60000;
  for (;;) {
    const result = operation.poll();
    if (result.state === "opened") return result.recovery;
    if (result.state !== "pending") return encrypted ? "The passphrase or key is not right" : "This is not a Mesh account key";
    if (Date.now() >= deadline) {
      operation.cancel();
      return "Timed out opening the account key";
    }
    sleep(10);
  }
}

export function selectSyncAccount(
  store: AccountStore, account: RemovableDocuments, recovery: Recovery,
  server: string, created: boolean
): string {
  const context = recoveryContext(recovery);
  if (!context) return "Invalid account vault";
  const text = deviceText(recovery.keys.accountId, server);
  const pending = account.writeIf(meshDeviceFile, text, { missing: true });
  const deadline = Date.now() + 30000;
  if (!pending) return "Could not save sync settings";
  while (!pending.done()) {
    if (pending.conflict() || pending.failed() || Date.now() >= deadline) return "Could not save sync settings";
    sleep(10);
  }
  const operation = store.select(recovery.keys, {
    expectedOwner: "", keepProfile: true, created, context, node: server
  });
  for (;;) {
    const result = operation.poll();
    if (result?.ok) return "";
    if (result) {
      // Never undo another writer's selection or replace their settings.
      const selected = store.read();
      if (selected.ok && !selected.keys && !selected.locked) {
        account.removeIf(meshDeviceFile, { text })?.done();
      }
      return "Could not save the account";
    }
    if (Date.now() >= deadline) return "Timed out saving the account";
    sleep(10);
  }
}

export function startSyncAccount(
  store: AccountStore, account: RemovableDocuments, action: string, path: string,
  say: (line: string) => void
): string {
  const selected = store.read();
  const device = account.read(meshDeviceFile);
  if (!selected.ok || !device.ok) return "Could not read the account";
  if (selected.keys || selected.locked || !device.missing) return "This device already has an account";
  const server = syncOrigin(store);
  if (!server) return "Choose a valid node first";
  let recovery: Recovery;
  if (action === "create") {
    const generated = createKeys(accountKeys);
    if (!generated.ok) return "Could not create the account";
    recovery = { keys: generated.keys, context: JSON.stringify({ werkzeug_vault: randomId() + randomId() }) };
  } else {
    const opened = readKey(path);
    if (typeof opened === "string") return opened;
    recovery = opened;
  }
  const error = selectSyncAccount(store, account, recovery, server, action === "create");
  if (!error) say(action === "create" ? "Created an account on this device" : "Signed in to account " + recovery.keys.accountId);
  return error;
}
