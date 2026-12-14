import { profileTransport } from "./profile-events";
import { startStandaloneAccounts } from "waozi/entity/profile";
import { privateDocuments } from "ziran/private-storage/scope";
import { documents } from "ziran/storage/documents";
import type { RemovableDocuments } from "ziran/storage/documents";
import { accountStorage } from "./account-storage";
import { dataTree } from "./data";
import { identityMigration } from "./identity-migration";
import type { LocalKey } from "./local-key";

interface Identity {
  records: RemovableDocuments;
  poll: () => boolean;
  status: () => string;
}

export function identity(key: LocalKey): Identity {
  if (key.platform() === "web") {
    return {
      records: privateDocuments(dataTree, ["records"]),
      poll: startStandaloneAccounts(undefined, undefined, profileTransport(true)),
      status: () => "done"
    };
  }
  const records = privateDocuments(dataTree, ["tao-records"]);
  const account = accountStorage(privateDocuments(dataTree, ["tao-identity"]), key);
  const migration = identityMigration(
    {
      account: privateDocuments(dataTree, ["account"]),
      journal: privateDocuments(dataTree, ["account", "switch"]),
      profile: privateDocuments(dataTree, ["profile"]),
      records: privateDocuments(dataTree, ["records"]),
      entity: documents("entity")
    },
    account,
    records,
    key
  );
  let current = "pending";
  let pollAccount: (() => boolean) | undefined;
  return {
    records,
    status: migration.status,
    poll: () => {
      const next = migration.frame();
      const changed = current !== next;
      current = next;
      if (next === "done" && pollAccount === undefined) {
        pollAccount = startStandaloneAccounts(
          account,
          undefined,
          profileTransport(false)
        );
      }
      return pollAccount === undefined ? changed : pollAccount() || changed;
    }
  };
}
