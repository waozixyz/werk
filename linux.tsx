import { service } from "ziran";
import { launchWerkzeug } from "./host/launch";
import { workbookSession } from "./host/workbook";
import taskmgr from "./build/taskmgr.zx.bin";
import workbook from "./build/workbook.zx.bin";

const monitor = service("taskmgr");

const { Workspace, close, mini, title } = launchWerkzeug({
  taskmgr: {
    image: taskmgr,
    broker: (name, request) => (name === "taskmgr" ? monitor(request) : undefined)
  },
  workbook: {
    image: workbook,
    documentSession: workbookSession
  }
});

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
