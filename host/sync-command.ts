import { parseJson, print } from "ziran";
import { isHex } from "ziran/bytes/hex";
import { sha256 } from "ziran/crypto/sha256";
import { isObject } from "ziran/json/json";
import { nodeOrigin } from "ziran/mesh/origin";
import { privateDocuments } from "ziran/private-storage/scope";
import { sleep, writeError } from "ziran/process/process";
import { accountSession, refreshAccount, signedInAccount } from "waozi/entity/profile";
import { accountStorage, meshDeviceFile } from "./account-storage";
import { authSelection, startAuthSyncNow } from "./auth-sync";
import type { AuthNetwork } from "./auth-sync";
import type { DocumentWrite } from "ziran/storage/client";
import { monotonicMilliseconds } from "ziran/time/time";
import { dataTree } from "./data";
import { syncLink } from "./sync-link";
import { deviceText, startSyncAccount } from "./sync-account";
import { identity } from "./identity";
import { localKey } from "./local-key";
import { protectedRecords, recordStore } from "./record-store";

function fail(message: string): number {
  writeError("werk: " + message + "\n");
  return 1;
}

function savePreference(write: DocumentWrite | undefined): string {
  if (!write) return "Could not save sync settings";
  const deadline = Date.now() + 30000;
  while (!write.done()) {
    if (write.conflict()) return "Sync settings changed, try again";
    if (write.failed() || Date.now() >= deadline) return "Could not save sync settings";
    sleep(10);
  }
  return "";
}

export function syncCommand(
  args: string[],
  key = localKey(),
  say: (line: string) => void = (line) => print(line),
  network?: AuthNetwork,
  clock = monotonicMilliseconds
): number {
  let action = args.length === 3 || (args.length === 4 && (args[2] === "key" || args[2] === "join")) ? args[2] : "";
  if (action !== "status" && action !== "pause" && action !== "resume" &&
      action !== "now" && action !== "create" && action !== "key" &&
      action !== "show" && action !== "join") {
    writeError("Usage: werk sync status|pause|resume|now|create|key [FILE]|show|join [CODE]\n");
    return 2;
  }
  // Headless commands never start the workspace background loop.
  const host = identity(key);
  const deadline = Date.now() + 30000;
  while (host.status() === "pending") {
    host.poll();
    if (Date.now() >= deadline) return fail("Timed out opening Werkzeug accounts");
    if (key.state() === "pending") sleep(10);
  }
  if (host.status() !== "done") return fail("Could not migrate Werkzeug accounts");
  const account = accountStorage(privateDocuments(dataTree, ["tao-identity"]), key);
  const linking = action === "show" || action === "join";
  if (linking || action === "create" || action === "key") {
    const session = accountSession();
    if (!session || !session.current()) return fail("Could not open the account");
    const sending = linking && !!session.owner;
    if (sending && !authSelection(session, () => signedInAccount.value, account)) {
      return fail("Sign in to the account and unlock it first");
    }
    const error = linking
      ? syncLink(session.store, account, action, args[3] ?? "", say)
      : startSyncAccount(session.store, account, action, args[3] ?? "", say);
    if (error) return fail(error);
    if (sending) return 0;
    refreshAccount();
    action = "now";
  }
  const saved = account.read(meshDeviceFile);
  if (!saved.ok) return fail("Could not read sync settings");
  const settings = saved.missing ? undefined : parseJson(saved.text).value;
  if (!saved.missing && (!isObject(settings) || typeof settings.paused !== "boolean" ||
      typeof settings.server !== "string" || !settings.server || nodeOrigin(settings.server) !== settings.server ||
      typeof settings.owner !== "string" || !isHex(settings.owner, 64) ||
      typeof settings.seed !== "string" || !isHex(settings.seed, 64) ||
      typeof settings.client !== "string" || !settings.client || settings.client.length >= 40)) {
    return fail("Invalid sync settings");
  }
  const session = accountSession();
  if (action === "status") {
    const records = recordStore(host.records, "auth.txt", protectedRecords("records/auth", key.get));
    let snapshot = records.snapshot();
    while (!snapshot && key.state() === "pending" && Date.now() < deadline) {
      sleep(10);
      snapshot = records.snapshot();
    }
    if (!snapshot) return fail("Could not read Auth accounts");
    let count = 0;
    for (const row of snapshot.rows) {
      if (!row.deleted) count++;
    }
    if (isObject(settings)) {
      say("Account: on " + settings.server);
      say(settings.paused ? "Sync: paused" : "Sync: on");
    } else if (session?.owner) {
      say("Account: selected in Profile");
      say("Sync: off");
    } else {
      say("Account: none on this device");
    }
    say("Auth accounts: " + count);
    return 0;
  }
  if (!isObject(settings) && action !== "resume") return fail("Sync is not configured on this device");
  if (isObject(settings) && action === "now" && settings.paused) return fail("Sync is paused in Profile");
  const selected = authSelection(session, () => signedInAccount.value, account);
  if (!session || !selected || (isObject(settings) && selected.keys.accountId !== settings.owner)) {
    return fail("Sign in to the account and unlock it first");
  }
  const context = parseJson(selected.context).value;
  if (!isObject(context) || typeof context.werkzeug_vault !== "string" ||
      !isHex(context.werkzeug_vault, 64)) return fail("Missing account vault");
  // Only an explicit resume may bind an empty Auth store to its selected node.
  if (!isObject(settings)) {
    const profile = session.store.profile(session.owner).read();
    const server = profile.ok ? nodeOrigin(profile.value.nodes[profile.value.preferred]) : "";
    if (!server) return fail("Choose a valid node in Profile first");
    const records = recordStore(host.records, "auth.txt", protectedRecords("records/auth", key.get));
    const snapshot = records.snapshot();
    if (!snapshot) return fail("Could not read Auth accounts");
    if (snapshot.rows.length) return fail("Cannot link an existing Auth store to this account");
    if (!selected.current()) return fail("Account changed, try again");
    const write = account.writeIf(meshDeviceFile, deviceText(session.owner, server), { missing: true });
    const error = savePreference(write);
    if (error) return fail(error);
    say("Sync: on");
    return 0;
  }
  const checkpoint = settings.auth_sync;
  if (checkpoint !== undefined) {
    const scope = sha256(JSON.stringify([
      settings.owner, settings.server, settings.client, settings.seed, context.werkzeug_vault
    ]));
    if (!isObject(checkpoint) || checkpoint.scope !== scope) {
      return fail("Auth sync checkpoint does not match this account and vault");
    }
  }
  if (!selected.current()) return fail("Account changed, try again");
  if (action === "now") {
    const until = clock() + 60000;
    const operation = startAuthSyncNow(account, host.records, key, selected, saved.text, network);
    for (let attempt = 0; attempt < 1200 && clock() < until; attempt++) {
      const status = operation.poll();
      if (status === "done") {
        say("Synced");
        return 0;
      }
      if (status === "cancel") return fail("Sync cancelled or account changed, try again");
      if (status === "save-error") return fail("Could not save sync settings");
      if (status !== "pending") return fail("Could not sync Auth accounts");
      sleep(50);
    }
    operation.cancel();
    return fail("The sync did not finish");
  }
  const paused = action === "pause";
  if (settings.paused !== paused) {
    settings.paused = paused;
    const write = account.writeIf(meshDeviceFile, JSON.stringify(settings), { text: saved.text });
    const error = savePreference(write);
    if (error) return fail(error);
  }
  say(paused ? "Sync: paused" : "Sync: on");
  return 0;
}
