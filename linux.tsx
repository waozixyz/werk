import { nativeWorkbook } from "./host/native-workbook";
import taskmgr from "./build/taskmgr.zx.bin";
import { print } from "ziran";
import { argv, exit } from "ziran/process/process";
import { authCommand } from "./host/auth-command";
import { launchDevice } from "./host/device";
import { syncCommand } from "./host/sync-command";
import { version } from "./version";

const words = argv();
if (words.length === 2 && (words[1] === "--version" || words[1] === "-v")) {
  print("werk " + version);
  exit(0);
}
if (words.length > 1 && words[1] === "auth") {
  exit(authCommand(words));
}
if (words.length > 1 && words[1] === "sync") {
  exit(syncCommand(words));
}

const { Workspace, close, mini, title, windowClass } = launchDevice(taskmgr, nativeWorkbook);

export default (
  <window
    title={title()}
    windowClass={windowClass}
    w={mini ? 460 : 860}
    h={mini ? 420 : 720}
    onCloseRequest={close}
  >
    <Workspace />
  </window>
);
