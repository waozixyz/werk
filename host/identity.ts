import { profileTransport } from "./profile-events";
import { authSelection, authSync } from "./auth-sync";
import { accountSession, signedInAccount, startStandaloneAccounts } from "waozi/entity/profile";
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
  suspendAuth?: () => void;
}

export function identity(key: LocalKey, allowAuthSync?: () => boolean): Identity {
  if (key.platform() === "web") {
    return {
      records: privateDocuments(dataTree, ["records"]),
      poll: startStandaloneAccounts(undefined, undefined, profileTransport(true), undefined, "explicit"),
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
  // Only the workspace opts in. Recheck its guard on every in-flight poll
  // so entering account management invalidates an already selected owner.
  const pollAuth = allowAuthSync === undefined
    ? undefined
    : authSync(account, records, key, () =>
        authSelection(accountSession(), () => allowAuthSync() ? signedInAccount.value : "", account)
      );
  let current = "pending";
  let pollAccount: (() => boolean) | undefined;
  return {
    records,
    status: migration.status,
    suspendAuth: () => {
      // An immediate close may have no next frame to cancel the transfer.
      if (allowAuthSync && !allowAuthSync()) pollAuth?.();
    },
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
      if (pollAccount === undefined || !allowAuthSync) return changed;
      const accountChanged = pollAccount();
      return pollAuth?.() || accountChanged || changed;
    }
  };
}
