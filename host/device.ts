import { service } from "ziran";
import type { Resource } from "ziran";
import { launchWerkzeug } from "./launch";
import type { StartDocumentSession } from "./workspace";
import workbook from "../build/workbook.zx.bin";

export function launchDevice(taskmgr: Resource, workbookSession: StartDocumentSession) {
  const monitor = service("taskmgr");
  const display = service("react");
  return launchWerkzeug({
    taskmgr: {
      image: taskmgr,
      broker: (name, request) => {
        if (name === "taskmgr") {
          return monitor(request);
        }
        if (name === "react" && request === "metrics") {
          return display(request);
        }
        return undefined;
      }
    },
    workbook: { image: workbook, documentSession: workbookSession }
  });
}
