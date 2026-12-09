import {
  privateDocuments,
  predecessorDocuments
} from "../../../../modules/private-storage/scope";
import { dashboard } from "./dashboard";
import { passMigration } from "./migrate";

const dataTree = {
  desktopDirectory: "werk",
  desktopOverride: "WERK_DATA",
  browserMount: "/pass-data",
  androidPredecessor: {
    file: "pass_preferences_pass",
    prefix: ".kryon_pass_",
    suffix: ".txt"
  }
};

export function hostData(installed: string[]) {
  const profile = privateDocuments(dataTree, ["profile"]);
  const layout = dashboard(profile, installed);
  const pass = privateDocuments(dataTree, ["apps", "pass"]);
  const predecessor = predecessorDocuments(dataTree);
  const migrate = passMigration(predecessor.read, pass, profile);
  let migration = "pending";

  function frame(): boolean {
    const change = layout.poll();
    const previous = migration;
    if (migration === "pending") {
      if (predecessor.failed()) {
        migration = "failed";
      } else if (predecessor.ready()) {
        migration = migrate();
      }
    }
    return previous !== migration || change;
  }

  function tool(id: string) {
    return privateDocuments(dataTree, ["apps", id]);
  }

  const records = privateDocuments(dataTree, ["records"]);

  return { layout, profile, pass, tool, records, frame, migration: () => migration };
}
