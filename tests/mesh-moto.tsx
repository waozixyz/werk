// Temporary app only. The harness supplies a synthetic frame, a loopback
// origin and a separate approval through this installation's private files.
import { print } from "ziran";
import { fileLibrary } from "ziran/files/workspace";
import { start, poll, cancel } from "ziran/http/text";
import { nodeOrigin } from "ziran/mesh/origin";
import { privateDocuments } from "ziran/private-storage/scope";
import { access, readRegular, readText, sleep, writeNewText } from "ziran/process/process";
import "ziran/qr/frame";
import { qr_scan_frame } from "ziran/qr/frame.c";
import { monotonicMilliseconds } from "ziran/time/time";
import { accountStore } from "waozi/entity/local-account";
import { accountFile, accountStorage, meshDeviceFile } from "../host/account-storage";
import { dataTree } from "../host/data";
import { identityMigration } from "../host/identity-migration";
import { protectedRecords } from "../host/record-store";
import { accountKeys } from "../host/legacy-identity";
import { localKey } from "../host/local-key";
import { isLocalSeal } from "../host/local-seal";
import { recordsService } from "../host/record-service";
import { syncCommand } from "../host/sync-command";
import { syncLink } from "../host/sync-link";

const key = localKey();
if (key.platform() !== "android") throw new Error("Private Android test only");
const lib = fileLibrary("werk-mesh-test");
const dir = lib.root() + "/";
function check(ok: boolean, label: string) {
  if (!ok) {
    writeNewText(dir + "failed", label);
    throw new Error(label);
  }
}
const origin = readText(dir + "node", 80) || "";
check(origin.startsWith("http://127.0.0.1:") && nodeOrigin(origin) === origin, "loopback only");
const raw = privateDocuments(dataTree, ["tao-identity"]);
const account = accountStorage(raw, key);
const store = accountStore(account, accountKeys);
const records = privateDocuments(dataTree, ["tao-records"]);
const service = recordsService(records, "auth", key);
function command(action: string, expected: string) {
  let output = "";
  const result = syncCommand(["werk", "sync", action], key, line => { output += line + "\n"; });
  check(!result && output.includes(expected), action);
}
// Use a separate private tree to exercise the 0.4.7 sealed-file migration
// with the same synthetic identity and the actual Android Keystore on restart.
function migrate(first: boolean) {
  const folder = (name: string) => privateDocuments(dataTree, ["test-upgrade", name]);
  const source = { account: folder("account"), records: folder("records"), journal: folder("switch"),
    profile: folder("profile"), entity: folder("entity") };
  const selected = store.read();
  if (!selected.ok || !selected.keys) throw new Error("Missing linked account");
  const device = JSON.parse(account.read(meshDeviceFile).text);
  const legacy = "server=" + origin + "\nclient=" + device.client + "\ndevice=" + device.seed +
    "\nvault=" + JSON.parse(selected.context).werkzeug_vault + "\npublic=" + selected.keys.publicKey +
    "\nprivate=" + selected.keys.privateKey + "\npaused=1\n";
  const profile = "name=Moto\nnode=" + origin + "\nnode_0=" + origin + "\npicture=4\n";
  const codec = protectedRecords("account/keys", key.get);
  if (first) {
    const sealed = codec.seal(legacy);
    check(source.profile.writeIf("settings.txt", profile, { missing: true })?.done() === true, "legacy profile");
    check(!!sealed && source.account.writeIf("keys.txt", sealed, { missing: true })?.done() === true, "legacy account");
    check(source.records.writeIf("auth.txt", records.read("auth.txt").text, { missing: true })?.done() === true, "legacy Auth");
  }
  const original = source.account.read("keys.txt").text;
  const rows = source.records.read("auth.txt").text;
  check(codec.open(original) === legacy && isLocalSeal(rows), "legacy inputs");
  const target = folder("new-account");
  const saved = accountStorage(target, key);
  const migrated = folder("new-records");
  function snapshot() {
    return [target.read(accountFile).text, target.read(meshDeviceFile).text, migrated.read("auth.txt").text];
  }
  const before = snapshot();
  const migration = identityMigration(source, saved, migrated, key);
  for (let i = 0; i < 32 && migration.status() === "pending"; i++) migration.frame();
  const auth = protectedRecords("records/auth", key.get);
  const wire = migrated.read("auth.txt").text;
  check(migration.status() === "done", "migration completed");
  const settings = JSON.parse(saved.read(meshDeviceFile).text);
  const restored = accountStore(saved, accountKeys).profile(selected.keys.accountId).read();
  check(restored.ok && restored.value.name === "Moto" && restored.value.picture === 4 &&
    restored.value.nodes[restored.value.preferred] === origin, "restored profile");
  const plain = auth.open(rows);
  check(saved.read(accountFile).text === account.read(accountFile).text &&
    settings.seed === device.seed && settings.paused && settings.server === origin &&
    isLocalSeal(wire) && !!plain && auth.open(wire) === plain, "legacy migration");
  check(source.account.read("keys.txt").text === original && source.records.read("auth.txt").text === rows &&
    source.profile.read("settings.txt").text === profile &&
    (first || JSON.stringify(snapshot()) === JSON.stringify(before)), "unchanged originals and second selection");
}
function join() {
  command("status", "Account: none on this device");
  const profile = store.profile("").update(value => {
    value.nodes = [origin];
    value.preferred = 0;
    return true;
  });
  check(profile.ok && profile.write.done(), "select node");
  const bytes = readRegular(dir + "frame", 262144);
  if (!bytes) throw new Error("Missing QR frame");
  let pixels = "";
  for (let pos = 0; pos < bytes.length; pos += 512) {
    pixels += String.fromCharCode(...bytes.subarray(pos, pos + 512));
  }
  const qr = qr_scan_frame(pixels, "image/x-ziran-gray");
  if (!qr.ok) {
    check(false, "QR frame rejected");
    return;
  }
  let digits = "";
  const error = syncLink(store, account, "join", qr.text, line => {
    if (line.startsWith("Compare these digits")) {
      digits = line.slice(-6);
      check(writeNewText(dir + "digits", digits), "comparison");
    }
  }, {
    transport: { start, poll, cancel }, seconds: () => monotonicMilliseconds() / 1000,
    wait: () => sleep(60), line: () => {
      for (let i = 0; i < 200 && !access(dir + "approve"); i++) sleep(50);
      return digits.length === 6 && readText(dir + "approve", 6) === digits ? "yes" : "no";
    }
  });
  check(!error, "pairing " + error);
  check(isLocalSeal(raw.read(accountFile).text) && isLocalSeal(raw.read(meshDeviceFile).text), "sealed account");
  command("now", "Synced");
  command("pause", "Sync: paused");
  migrate(true);
  const list = JSON.parse(service('{"op":"list"}'));
  check(list.state === "done" && list.items.length === 1 && list.items[0].id === readText(dir + "id", 64), "received record");
  const request = JSON.parse(service(JSON.stringify({ op: "remove", id: list.items[0].id })));
  check(request.state === "pending" && JSON.parse(service(JSON.stringify({ op: "status", id: request.id }))).state === "done", "queued deletion");
  check(isLocalSeal(records.read("auth.txt").text), "sealed pending edit");
  check(writeNewText(dir + "paused", "ok"), "paused marker");
}
if (!access(dir + "paused")) {
  join();
} else {
  command("status", "Sync: paused\nAuth accounts: 0");
  migrate(false);
  command("resume", "Sync: on");
  command("now", "Synced");
  check(writeNewText(dir + "resumed", "ok"), "resumed marker");
}
lib.close();
print("Mesh test stage complete");
export default <window title="Werkzeug link test" w={320} h={160}><main>Werkzeug link test</main></window>;
