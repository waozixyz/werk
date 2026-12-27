// Build the Auth guest first, then run from Werkzeug:
// ../../ziran/ziran/ziran build tests/identity-migration.ts --target native -o "$TMPDIR/migration"
// d=$(mktemp -d)
// HOME="$d" XDG_DATA_HOME="$d/data" XDG_CONFIG_HOME="$d/config" WERK_DATA="$d/werk-test" "$TMPDIR/migration"
// Remove the temporary directory after the run. It contains synthetic private keys.
import { print, randomId } from "ziran";
import { modes } from "ziran/app/protocol";
import { decodeHex } from "ziran/bytes/hex";
import { openEmbedded } from "ziran/embedded-app/embedded";
import { createKeys } from "ziran/mesh/keys";
import { readRecovery } from "ziran/mesh/recovery";
import { privateDocuments } from "ziran/private-storage/scope";
import { env, exit, writeError } from "ziran/process/process";
import type { RemovableDocuments } from "ziran/storage/client";
import { profileStore } from "waozi/entity/profile";
import auth from "../build/auth.zx.bin";
import { accountFile, accountStorage, meshDeviceFile } from "../host/account-storage";
import { authCrypto } from "../host/auth-crypto";
import { toolBroker } from "../host/broker";
import { dataTree } from "../host/data";
import { identityMigration } from "../host/identity-migration";
import { accountKeys } from "../host/legacy-identity";
import { isLocalSeal } from "../host/local-seal";
import { recordsService } from "../host/record-service";
import { protectedRecords } from "../host/record-store";

function check(ok: boolean, label: string): void {
  if (!ok) {
    writeError("identity migration failed: " + label + "\n");
    exit(1);
  }
}

function seed(store: RemovableDocuments, name: string, text: string): void {
  const write = store.writeIf(name, text, { missing: true });
  check(write !== undefined && write.done(), "seed " + name);
}

const local = decodeHex(randomId() + randomId());
const key = {
  platform: () => "linux",
  get: () => local,
  retry: () => {},
  state: () => "ready"
};
const id = "0123456789abcdef0123456789abcdef";
const link = "otpauth://totp/Example:alice?secret=JBSWY3DPEHPK3PXP&issuer=Example";
const table = id + "\t1700000000000\tV\t1\t" + link + "\n" +
  "removed\t1700000000001\tD\t0\t\n";

function code(store: RemovableDocuments): string {
  const records = recordsService(store, "auth", key);
  const app = openEmbedded(auth, toolBroker(privateDocuments(dataTree, ["apps", "auth"]),
    (name, raw) => name === "werkzeug-records" ? records(raw) :
      name === "auth-crypto" ? authCrypto(raw) : undefined));
  if (app === undefined) return "";
  const raw = app.command(JSON.stringify({
    mode: modes.command,
    command: JSON.stringify({ headless: { op: "code", id } })
  }));
  app.close();
  if (raw === undefined) return "";
  const response = JSON.parse(raw) as { reply: string };
  const result = JSON.parse(response.reply) as { code: number; out: string };
  return result.code === 0 ? result.out.split(" ")[0] : "";
}

function run(): number {
  const root = env("WERK_DATA");
  check(root !== null && root === env("HOME") + "/werk-test" &&
    env("XDG_DATA_HOME") === env("HOME") + "/data", "isolated test directories");
  const generated = createKeys(accountKeys);
  if (!generated.ok) return 1;
  const keys = generated.keys;
  const owner = keys.accountId;
  const vault = randomId() + randomId();
  const device = randomId() + randomId();
  const server = "https://waozi.xyz";
  // v0.4.7 SaveAccount and profile.zi write newline-separated fields.
  const legacy = "server=" + server + "\nclient=fixture\ndevice=" + device +
    "\nvault=" + vault + "\npublic=" + keys.publicKey + "\nprivate=" + keys.privateKey + "\npaused=1\n";
  // Non-default display preferences require a window. tests/earlier-display.tsx covers them.
  const settings = "name=Alice\nnode=" + server + "\nnode_0=" + server +
    "\npicture=4\ntheme_mode=0\naccent=0\nmaterial=1\n";
  const source = {
    account: privateDocuments(dataTree, ["account"]),
    journal: privateDocuments(dataTree, ["account", "switch"]),
    profile: privateDocuments(dataTree, ["profile"]),
    records: privateDocuments(dataTree, ["records"]),
    entity: privateDocuments(dataTree, ["entity"])
  };
  seed(source.account, "keys.txt", legacy);
  seed(source.profile, "settings.txt", settings);
  seed(source.records, "auth.txt", table);
  let first = "";
  for (let pass = 1; pass <= 2; pass++) {
    const raw = privateDocuments(dataTree, ["tao-identity"]);
    const records = privateDocuments(dataTree, ["tao-records"]);
    const account = accountStorage(raw, key);
    const migration = identityMigration(source, account, records, key);
    for (let frame = 0; frame < 32 && migration.status() === "pending"; frame++) {
      migration.frame();
    }
    check(migration.status() === "done" && raw.read(".werk-identity-v1").text === "1\n", "completion");
    const recovery = readRecovery(account.read(accountFile).text, accountKeys);
    check(recovery.ok && recovery.recovery.keys.accountId === owner &&
      recovery.recovery.keys.publicKey === keys.publicKey &&
      recovery.recovery.keys.privateKey === keys.privateKey &&
      recovery.recovery.context === JSON.stringify({ werkzeug_vault: vault }), "keys and vault");
    const mesh = JSON.parse(account.read(meshDeviceFile).text) as {
      owner: string; seed: string; client: string; server: string; paused: boolean
    };
    check(mesh.owner === owner && mesh.seed === device && mesh.client === "fixture" &&
      mesh.server === server && mesh.paused, "device settings");
    const profile = profileStore(account, owner).read();
    check(profile.ok && !profile.missing && profile.value.owner_id === owner &&
      profile.value.name === "Alice" && profile.value.picture === 4 &&
      profile.value.theme === 0 && profile.value.accent === 0 && profile.value.material &&
      profile.value.nodes.length === 1 && profile.value.nodes[profile.value.preferred] === server,
      "profile");
    const wire = records.read("auth.txt").text;
    const saved = raw.read(accountFile).text;
    const settingsWire = raw.read(meshDeviceFile).text;
    check(isLocalSeal(saved) && isLocalSeal(settingsWire) && isLocalSeal(wire), "local seals");
    check(protectedRecords("records/auth", key.get).open(wire) === table, "exact Auth rows");
    const before = code(source.records);
    const after = code(records);
    // A 30-second TOTP window may turn over between the two reads.
    check(after.length === 6 && (before === after || code(source.records) === after), "Auth code");
    check(source.account.read("keys.txt").text === legacy &&
      source.profile.read("settings.txt").text === settings &&
      source.records.read("auth.txt").text === table, "legacy originals");
    const snapshot = JSON.stringify([saved, settingsWire, wire, profile.ok && profile.version.text]);
    if (pass === 1) first = snapshot;
    else check(snapshot === first, "unchanged second launch");
    print("pass " + pass + ": recovery, vault, device, profile, Auth rows and TOTP, seals, originals OK");
  }
  return 0;
}

exit(run());
