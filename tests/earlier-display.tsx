// Run: ziran build tests/earlier-display.tsx --target native -o build/earlier-display
//      ../../ziran/ziran/tools/private-app build/earlier-display
import { print, readData, writeData } from "ziran";
import { exit, writeError } from "ziran/process/process";
import { createKeys } from "ziran/mesh/keys";
import { writeRecovery } from "ziran/mesh/recovery";
import type { DocumentVersion, RemovableDocuments } from "ziran/storage/client";
import { accountFile } from "../host/account-storage";
import { identityMigration } from "../host/identity-migration";
import { accountKeys } from "../host/legacy-identity";

function documents(files: Record<string, string>): RemovableDocuments {
  const finished = { done: () => true, failed: () => false, conflict: () => false };
  function read(name: string) {
    const text: string | undefined = files[name];
    return { ok: true, missing: text === undefined, text: text ?? "" };
  }
  function write(name: string, text: string) {
    files[name] = text;
    return finished;
  }
  function remove(name: string) {
    delete files[name];
    return finished;
  }
  return {
    ready: () => true,
    failed: () => false,
    read,
    write,
    remove,
    writeIf: (name: string, text: string, _expected: DocumentVersion) => write(name, text),
    removeIf: (name: string, _expected: DocumentVersion) => remove(name)
  };
}

/** The first start with the settings of 0.4.7; returns what Entity shows afterwards. */
function firstStart(settings: string, owner: string, recovery: string): string {
  const migration = identityMigration(
    {
      account: documents({}),
      journal: documents({}),
      profile: documents({ "settings.txt": settings }),
      records: documents({}),
      entity: documents(recovery === "" ? {} : { [accountFile]: recovery })
    },
    documents({}),
    documents({}),
    { platform: () => "", get: () => undefined, retry: () => {}, state: () => "ready" }
  );
  for (let turn = 0; turn < 20 && migration.status() === "pending"; turn++) {
    migration.frame();
  }
  if (migration.status() !== "done") {
    return "the move ended as " + migration.status();
  }
  return readData<string>("entity", "display-entity-" + (owner || "guest"), "");
}

const style = (theme: number, accent: number) =>
  JSON.stringify({ theme, accent, text_scale: 100, theme_flags: 0 });
const created = createKeys(accountKeys);
if (!created.ok) {
  writeError("no account keys\n");
  exit(1);
} else {
  const id = created.keys.accountId;
  const recovery = writeRecovery({ keys: created.keys, context: "" }) ?? "";
  // 0.4.7 dark (2) with its accent 3, which is Entity's 6.
  const dark = "theme_mode=2\naccent=3\n";
  const cases: [string, string, string, string][] = [
    ["an earlier choice is taken over", dark, "", style(2, 6)],
    ["a new light choice with another color stays", dark, style(1, 9), style(1, 9)],
    ["a new choice of the defaults stays", dark, style(0, 0), style(0, 0)],
    ["no earlier choice leaves the defaults", "name=Alice\n", "", ""]
  ];
  for (const owner of ["", id]) {
    for (const [name, settings, chosen, expected] of cases) {
      writeData("entity", "display-entity-" + (owner || "guest"), chosen);
      const shown = firstStart(settings, owner, owner === "" ? "" : recovery);
      if (shown !== expected) {
        writeError(
          `${name}, ${owner === "" ? "guest" : "account"}: ${shown}, not ${expected}\n`
        );
        exit(1);
      }
    }
  }
  print("PASS the light, dark and color choice of 0.4.7");
  exit(0);
}

// Only an app with a window can keep data.
export default <window title="Earlier display" w={200} h={100} />;
