import { parseJson, readData, writeData } from "ziran";
import { isObject } from "ziran/json/json";
import { readRecovery, writeRecovery } from "ziran/mesh/recovery";
import type { Recovery } from "ziran/mesh/recovery";
import type {
  DocumentWrite,
  ReadableDocuments,
  RemovableDocuments
} from "ziran/storage/client";
import { profileStore } from "waozi/entity/profile";
import { accountFile, meshDeviceFile } from "./account-storage";
import {
  accountKeys,
  applyLegacyProfile,
  legacyAccount,
  legacyDisplay
} from "./legacy-identity";
import type { LegacyAccount } from "./legacy-identity";
import type { LocalKey } from "./local-key";
import { isLocalSeal } from "./local-seal";
import { protectedRecords } from "./record-store";

interface Sources {
  account: ReadableDocuments;
  journal: ReadableDocuments;
  profile: ReadableDocuments;
  records: ReadableDocuments;
  entity: RemovableDocuments;
}

const marker = ".werk-identity-v1";
const authFile = "auth.txt";
const legacyKeyFile = "keys.txt";
const absent = { ok: true, missing: true, text: "" };

function legacySnapshot(source: Sources) {
  const begin = source.journal.read("pending");
  if (!begin.ok) {
    return undefined;
  }
  const transaction = begin.text;
  if (
    !begin.missing &&
    transaction !== "00" &&
    transaction !== "01" &&
    transaction !== "10" &&
    transaction !== "11"
  ) {
    return undefined;
  }
  const keyStore = begin.missing ? source.account : source.journal;
  const recordStore = begin.missing ? source.records : source.journal;
  const key = begin.text.charAt(0) === "0" ? absent : keyStore.read(legacyKeyFile);
  const records = begin.text.charAt(1) === "0" ? absent : recordStore.read(authFile);
  const finish = source.journal.read("pending");
  if (
    !key.ok ||
    !records.ok ||
    !finish.ok ||
    begin.missing !== finish.missing ||
    begin.text !== finish.text
  ) {
    return undefined;
  }
  if (
    !begin.missing &&
    ((begin.text.charAt(0) === "1" && key.missing) ||
      (begin.text.charAt(1) === "1" && records.missing))
  ) {
    return undefined;
  }
  return { key, records };
}

function migrateRecovery(
  previous: Recovery | undefined,
  legacy: Recovery | undefined
): Recovery | null | undefined {
  if (previous === undefined || legacy === undefined) {
    return previous ?? legacy;
  }
  if (previous.keys.accountId !== legacy.keys.accountId) {
    return null;
  }
  const existing = parseJson(previous.context === "" ? "{}" : previous.context);
  const migrated = parseJson(legacy.context);
  if (
    !existing.ok ||
    !isObject(existing.value) ||
    !migrated.ok ||
    !isObject(migrated.value)
  ) {
    return null;
  }
  const vault = migrated.value.werkzeug_vault;
  if (
    existing.value.werkzeug_vault !== undefined &&
    existing.value.werkzeug_vault !== vault
  ) {
    return null;
  }
  existing.value.werkzeug_vault = vault;
  return { keys: previous.keys, context: JSON.stringify(existing.value) };
}

export function identityMigration(
  source: Sources,
  destination: RemovableDocuments,
  records: RemovableDocuments,
  key: LocalKey
) {
  const legacyKeys = protectedRecords("account/keys", key.get);
  const localRecords = protectedRecords("records/auth", key.get);
  const stores: ReadableDocuments[] = [
    source.account,
    source.journal,
    source.profile,
    source.records,
    source.entity,
    destination,
    records
  ];
  let status = "pending";
  let pending: DocumentWrite | undefined;

  function failed(): string {
    if (key.state() !== "pending") {
      status = "failed";
    }
    return status;
  }

  function queue(write: DocumentWrite | undefined): string {
    pending = write;
    return write === undefined ? failed() : status;
  }

  function frame(): string {
    if (status !== "pending") {
      return status;
    }
    for (let index = 0; index < stores.length; index++) {
      const store = stores[index];
      if (store.failed()) {
        return failed();
      }
      if (!store.ready()) {
        return status;
      }
    }
    if (pending !== undefined) {
      if (pending.done() || pending.conflict()) {
        pending = undefined;
      } else {
        return pending.failed() ? failed() : status;
      }
    }
    const done = destination.read(marker);
    if (!done.ok) {
      return failed();
    }
    if (!done.missing) {
      if (
        done.text !== "1\n" ||
        !destination.read(accountFile).ok ||
        !destination.read(meshDeviceFile).ok
      ) {
        return failed();
      }
      status = "done";
      return status;
    }
    const snapshot = legacySnapshot(source);
    const oldProfile = source.profile.read("settings.txt");
    const currentAccount = source.entity.read(accountFile);
    if (snapshot === undefined || !oldProfile.ok || !currentAccount.ok) {
      return failed();
    }
    let legacy: LegacyAccount | undefined;
    if (!snapshot.key.missing) {
      const plain = legacyKeys.open(snapshot.key.text);
      legacy = plain === undefined ? undefined : legacyAccount(plain);
      if (legacy === undefined) {
        return failed();
      }
    }
    let previous: Recovery | undefined;
    if (!currentAccount.missing) {
      const parsed = readRecovery(currentAccount.text, accountKeys);
      if (!parsed.ok) {
        return failed();
      }
      previous = parsed.recovery;
    }
    const account = migrateRecovery(
      previous,
      legacy === undefined ? undefined : legacy.recovery
    );
    if (account === null) {
      return failed();
    }
    const owner = account === undefined ? "" : account.keys.accountId;
    const target = profileStore(destination, owner);
    const targetProfile = target.read();
    if (!targetProfile.ok) {
      return failed();
    }
    if (targetProfile.missing) {
      const known = profileStore(source.entity, owner).read();
      if (!known.ok) {
        return failed();
      }
      if (!known.missing || !oldProfile.missing || legacy !== undefined) {
        const value = known.value;
        if (
          known.missing &&
          !applyLegacyProfile(
            value,
            oldProfile.text,
            legacy === undefined ? "" : legacy.server
          )
        ) {
          return failed();
        }
        const change = target.write(value, targetProfile.version);
        return queue(change.ok ? change.write : undefined);
      }
    }
    if (!snapshot.records.missing) {
      const saved = records.read(authFile);
      const plain = localRecords.open(snapshot.records.text);
      if (!saved.ok || plain === undefined) {
        return failed();
      }
      if (saved.missing) {
        const wire = localRecords.seal(plain);
        if (wire === undefined) {
          return failed();
        }
        return queue(records.writeIf(authFile, wire, { missing: true }));
      }
      const copied = isLocalSeal(saved.text)
        ? localRecords.open(saved.text)
        : undefined;
      if (copied !== plain) {
        return failed();
      }
    }
    if (account !== undefined) {
      const recovery = writeRecovery(account);
      const saved = destination.read(accountFile);
      if (recovery === undefined || !saved.ok) {
        return failed();
      }
      if (saved.missing) {
        return queue(destination.writeIf(accountFile, recovery, { missing: true }));
      }
      if (saved.text !== recovery) {
        return failed();
      }
    }
    if (legacy !== undefined) {
      const saved = destination.read(meshDeviceFile);
      if (!saved.ok) {
        return failed();
      }
      if (saved.missing) {
        return queue(
          destination.writeIf(meshDeviceFile, legacy.device, { missing: true })
        );
      }
      if (saved.text !== legacy.device) {
        return failed();
      }
    }
    const display = oldProfile.missing ? undefined : legacyDisplay(oldProfile.text);
    const place = "display-entity-" + (owner || "guest");
    if (display !== undefined && readData<string>("entity", place, "") === "") {
      writeData("entity", place, display);
    }
    return queue(destination.writeIf(marker, "1\n", { missing: true }));
  }

  return { frame, status: () => status };
}
