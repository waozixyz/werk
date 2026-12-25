// ../../ziran/ziran build tests/sync-command.ts --target native -o "$d/check"
// HOME="$d" XDG_DATA_HOME="$d/data" XDG_CONFIG_HOME="$d/config" WERK_DATA="$d/werk-test" "$d/check"
import { parseJson, print, randomId } from "ziran";
import { decodeHex } from "ziran/bytes/hex";
import { sha256 } from "ziran/crypto/sha256";
import { isObject } from "ziran/json/json";
import { createKeys } from "ziran/mesh/keys";
import { privateDocuments } from "ziran/private-storage/scope";
import { env } from "ziran/process/process";
import { accountStorage, meshDeviceFile } from "../host/account-storage";
import { dataTree } from "../host/data";
import { accountKeys } from "../host/legacy-identity";
import { isLocalSeal } from "../host/local-seal";
import { syncCommand } from "../host/sync-command";

function check(ok: boolean, label: string): void {
  if (!ok) throw new Error(label);
}

const home = env("HOME");
check(!!home && env("WERK_DATA") === home + "/werk-test" &&
  env("XDG_DATA_HOME") === home + "/data" && env("XDG_CONFIG_HOME") === home + "/config",
  "Use an isolated test directory");
const secret = decodeHex(randomId() + randomId());
const key = {
  platform: () => "linux", get: () => secret, retry: () => {}, state: () => "ready"
};
function run(action: string, expected: number, output: string): void {
  let actual = "";
  const result = syncCommand(["werk", "sync", action], key, (line) => {
    actual += line + "\n";
  });
  check(result === expected && actual === output, action + " result and public output");
}

run("now", 2, "");
check(syncCommand(["werk", "sync"], key) === 2, "missing action");
check(syncCommand(["werk", "sync", "status", "extra"], key) === 2, "extra argument");
const generated = createKeys(accountKeys);
if (!generated.ok) throw new Error("Could not generate test account");
const keys = generated.keys;
const server = "https://waozi.xyz";
const vault = randomId() + randomId();
const seed = randomId() + randomId();
const legacy = "server=" + server + "\nclient=fixture\ndevice=" + seed + "\nvault=" + vault +
  "\npublic=" + keys.publicKey + "\nprivate=" + keys.privateKey + "\npaused=1\n";
const table = "first\t1700000000000\tV\t1\tsensitive\nremoved\t1700000000001\tD\t0\t\n" +
  "last\t1700000000002\tV\t0\tprivate\n";
check(privateDocuments(dataTree, ["account"]).writeIf("keys.txt", legacy, { missing: true })?.done() === true, "seed account");
check(privateDocuments(dataTree, ["records"]).writeIf("auth.txt", table, { missing: true })?.done() === true, "seed records");
const raw = privateDocuments(dataTree, ["tao-identity"]);
const account = accountStorage(raw, key);
run("status", 0, "Account: on " + server + "\nSync: paused\nAuth accounts: 2\n");
run("resume", 0, "Sync: on\n");
run("pause", 0, "Sync: paused\n");
const settings = parseJson(account.read(meshDeviceFile).text).value;
if (!isObject(settings)) throw new Error("Missing migrated settings");
const scope = sha256(JSON.stringify([keys.accountId, server, "fixture", seed, vault]));
settings.auth_sync = { scope, since: 42, device: "preserve" };
settings.extra = "unchanged";
function save(): void {
  check(account.write(meshDeviceFile, JSON.stringify(settings))?.done() === true, "save settings");
}
save();
run("resume", 0, "Sync: on\n");
settings.paused = false;
check(account.read(meshDeviceFile).text === JSON.stringify(settings), "preserve checkpoint and fields");
const wire = raw.read(meshDeviceFile).text;
check(isLocalSeal(wire) && !wire.includes(seed), "sealed after resume");
run("status", 0, "Account: on " + server + "\nSync: on\nAuth accounts: 2\n");
run("resume", 0, "Sync: on\n");
check(raw.read(meshDeviceFile).text === wire, "idempotent resume");
run("pause", 0, "Sync: paused\n");
settings.paused = true;
check(account.read(meshDeviceFile).text === JSON.stringify(settings), "pause persisted");
const origin = "account-origin." + keys.accountId + ".json";
check(account.write(origin, JSON.stringify({ version: 1, created: true, localOnly: true }))?.done() === true,
  "mark account local");
run("resume", 1, "");
check(account.read(meshDeviceFile).text === JSON.stringify(settings), "reject local-only owner");
check(account.remove(origin)?.done() === true, "clear local origin");
settings.auth_sync = { scope: randomId() + randomId(), since: 42 };
save();
run("resume", 1, "");
check(account.read(meshDeviceFile).text === JSON.stringify(settings), "reject vault mismatch");
settings.owner = randomId() + randomId();
settings.auth_sync = { scope: sha256(JSON.stringify([settings.owner, server, "fixture", seed, vault])) };
save();
run("resume", 1, "");
check(account.read(meshDeviceFile).text === JSON.stringify(settings), "reject owner mismatch");
check(account.remove(meshDeviceFile)?.done() === true, "remove device");
run("status", 0, "Account: none on this device\nAuth accounts: 2\n");
run("pause", 1, "");
check(privateDocuments(dataTree, ["tao-records"]).write("auth.txt", wire)?.done() === true, "wrong-purpose seal");
run("status", 1, "");
print("Sync command checks passed");
