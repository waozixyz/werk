// Headless integration entrypoint for peers without the Workbook libraries.
import { argv, env, exit } from "ziran/process/process";
import { authCommand } from "../host/auth-command";
import { syncCommand } from "../host/sync-command";

const home = env("HOME");
const node = env("WERK_SYNC_SERVER");
if (!home || env("WERK_DATA") !== home + "/werk-test" ||
    env("XDG_DATA_HOME") !== home + "/data" || !node?.startsWith("http://127.0.0.1:")) {
  throw new Error("Use a private test home and a loopback Mesh node");
}
const args = argv();
if (args[1] === "auth") exit(authCommand(args));
if (args[1] === "sync") exit(syncCommand(args));
exit(2);
