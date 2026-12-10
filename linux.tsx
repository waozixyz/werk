import { service } from "ziran";
import { launchWerkzeug } from "./host/launch";
import taskmgr from "./build/taskmgr.zx.bin";

const monitor = service("taskmgr");

const { Workspace, mini } = launchWerkzeug(taskmgr, (name, request) =>
  name === "taskmgr" ? monitor(request) : undefined
);

export default (
  <window title="Werkzeug" w={mini ? 460 : 860} h={mini ? 420 : 720}>
    <Workspace />
  </window>
);
