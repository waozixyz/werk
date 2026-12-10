import type { Resource } from "ziran";
import { argv } from "ziran/process/process";
import type { EmbeddedBroker } from "ziran/embedded-app/embedded";
import { homeTools } from "./catalog";
import { createWorkspace } from "./workspace";
import type { WorkspaceTool } from "./workspace";
import pass from "../build/pass.zx.bin";
import auth from "../build/auth.zx.bin";
import calculator from "../build/calculator.zx.bin";
import clock from "../build/clock.zx.bin";
import calendar from "../build/calendar.zx.bin";
import gallery from "../build/gallery.zx.bin";
import "ziran/mui/palette.css";
import "ziran/mui/foundation.css";
import "ziran/mui/typography.css";
import "ziran/mui/controls.css";
import "ziran/mui/surfaces.css";

const images: Record<string, Resource | undefined> = {
  pass,
  auth,
  calculator,
  clock,
  calendar,
  gallery
};

export function launchWerkzeug(taskmgr?: Resource, taskmgrBroker?: EmbeddedBroker) {
  const tools: WorkspaceTool[] = [];
  for (let index = 0; index < homeTools.length; index++) {
    const tool = homeTools[index];
    const image = tool.id === "taskmgr" ? taskmgr : images[tool.id];
    if (image !== undefined) {
      tools.push({
        id: tool.id,
        name: tool.name,
        detail: tool.detail,
        artwork: tool.artwork,
        image,
        broker: tool.id === "taskmgr" ? taskmgrBroker : undefined
      });
    }
  }

  const args = argv();
  let initialTool = "";
  let mini = false;
  for (let index = 1; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--app" && index + 1 < args.length) {
      initialTool = args[++index];
    } else if (arg.startsWith("--app=")) {
      initialTool = arg.slice(6);
    } else if (arg === "--mini") {
      mini = true;
    }
  }

  const Workspace = createWorkspace({
    tools,
    initialTool,
    mini,
    unlocked: (app) => app === "werk"
  });

  return { Workspace, mini };
}
