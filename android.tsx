import { service } from "ziran";
import { androidWorkbook } from "./host/android-workbook";
import taskmgr from "./build/taskmgr-android.zx.bin";
import { launchDevice } from "./host/device";

const { Workspace, close, mini, title } = launchDevice(
  taskmgr,
  androidWorkbook,
  service("clock")
);

export default (
  <window
    title={title()}
    w={mini ? 460 : 860}
    h={mini ? 420 : 720}
    onCloseRequest={close}
  >
    <Workspace />
  </window>
);
