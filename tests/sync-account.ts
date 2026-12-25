// Use a fresh WERK_DATA=$HOME/werk-test and a private HOME per invocation.
import { parseJson, print, randomId } from "ziran";
import { cancel, poll, start } from "ziran/argon2id/derive";
import { decodeHex } from "ziran/bytes/hex";
import { isObject } from "ziran/json/json";
import { createKeys } from "ziran/mesh/keys";
import { writeRecovery } from "ziran/mesh/recovery";
import { privateDocuments } from "ziran/private-storage/scope";
import { env, sleep, writeNewText } from "ziran/process/process";
import { accountStore, startSealBackup } from "waozi/entity/local-account";
import { accountFile, accountStorage, meshDeviceFile } from "../host/account-storage";
import { dataTree } from "../host/data";
import { accountKeys } from "../host/legacy-identity";
import { isLocalSeal } from "../host/local-seal";
import { recoveryContext, startSyncAccount } from "../host/sync-account";

function check(ok: boolean, title: string) {
  if (!ok) throw new Error(title);
}
const home = env("HOME");
if (!home || env("WERK_DATA") !== home + "/werk-test") throw new Error("Use isolated storage");
const bytes = decodeHex(randomId() + randomId());
const key = { get: () => bytes, state: () => "ready", platform: () => "linux", retry: () => {} };
const generated = createKeys(accountKeys);
if (!generated.ok) throw new Error("key generation");
const keys = generated.keys;
const recovery = { keys, context: "" };
const backup = startSealBackup(recovery, "test passphrase 42", { start, poll, cancel }, randomId, true);
const until = Date.now() + 30000;
let result = backup.poll();
while (result.state === "pending" && Date.now() < until) {
  sleep(10);
  result = backup.poll();
}
if (result.state === "error") throw new Error(result.error);
check(result.state === "sealed" && writeNewText(home + "/encrypted.key", result.text), "encrypted fixture");
const context = recoveryContext(recovery);
check(!!context && context === recoveryContext(recovery), "deterministic plain key vault");
check(!recoveryContext({ keys, context: '{"werkzeug_vault":"invalid"}' }), "invalid vault");
for (const mode of ["create", "plain", "vault"]) {
  const raw = privateDocuments(dataTree, [mode]);
  const account = accountStorage(raw, key);
  const store = accountStore(account, accountKeys);
  const path = home + "/" + mode + ".key";
  const source = mode === "vault" ? JSON.stringify({ werkzeug_vault: randomId() + randomId() }) : "";
  const document = writeRecovery({ keys, context: source });
  check(!!document && writeNewText(path, document), "synthetic recovery");
  let output = "";
  const say = (line: string) => { output += line; };
  check(!!startSyncAccount(store, account, "key", path + ".missing", say), "missing file");
  check(raw.read(meshDeviceFile).missing && raw.read(accountFile).missing, "no partial account");
  const error = startSyncAccount(store, account, mode === "create" ? mode : "key", path, say);
  if (error) throw new Error(error);
  const selected = accountStore(account, accountKeys).read();
  if (!selected.ok || !selected.keys) throw new Error("reopen account");
  const settings = parseJson(account.read(meshDeviceFile).text).value;
  check(isObject(settings) && settings.server === env("WERK_SYNC_SERVER") && !settings.paused &&
    settings.owner === selected.keys.accountId, "device binding");
  check(mode === "create" ? selected.keys.accountId !== keys.accountId :
    selected.keys.accountId === keys.accountId && selected.context === (source || context), "vault retained");
  check(isLocalSeal(raw.read(accountFile).text) && isLocalSeal(raw.read(meshDeviceFile).text), "seals");
  const original = raw.read(accountFile).text;
  check(!!startSyncAccount(store, account, "create", "", say) && raw.read(accountFile).text === original,
    "existing account stays unchanged");
  check(!output.includes(keys.privateKey) && !output.includes(selected.context), "no secrets printed");
}
print("Created and reopened accounts, imported plain and vault-bearing keys, checked seals and duplicate rejection");
