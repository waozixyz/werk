import { print, type Resource } from "ziran";
import { argv, exit } from "ziran/process/process";
import type { EmbeddedBroker } from "ziran/embedded-app/embedded";
import { homeTools } from "./catalog";
import { createWorkspace } from "./workspace";
import type { StartDocumentSession, WorkspaceTool } from "./workspace";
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

interface NativeTool {
  image: Resource;
  broker?: EmbeddedBroker;
  documentSession?: StartDocumentSession;
}

export function launchWerkzeug(
  nativeTools: Record<string, NativeTool | undefined> = {}
) {
  const tools: WorkspaceTool[] = [];
  for (let index = 0; index < homeTools.length; index++) {
    const tool = homeTools[index];
    const nativeTool = nativeTools[tool.id];
    const image = nativeTool === undefined ? images[tool.id] : nativeTool.image;
    if (image !== undefined) {
      tools.push({
        id: tool.id,
        name: tool.name,
        detail: tool.detail,
        artwork: tool.artwork,
        image,
        broker: nativeTool === undefined ? undefined : nativeTool.broker,
        documentSession:
          nativeTool === undefined ? undefined : nativeTool.documentSession
      });
    }
  }

  const args = argv();
  let initialTool = "";
  let direct = false;
  let mini = false;
  for (let index = 1; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--app") {
      direct = true;
      if (index + 1 < args.length && !args[index + 1].startsWith("--")) {
        initialTool = args[++index];
      } else {
        initialTool = "";
      }
    } else if (arg.startsWith("--app=")) {
      direct = true;
      initialTool = arg.slice(6);
    } else if (arg === "--mini") {
      mini = true;
    }
  }

  let selected: WorkspaceTool | undefined;
  for (let index = 0; index < tools.length; index++) {
    if (tools[index].id === initialTool) {
      selected = tools[index];
      break;
    }
  }
  if (direct && selected === undefined) {
    print("Werkzeug: app is unavailable");
    exit(1);
  }
  const workspace = createWorkspace({
    tools,
    initialTool: selected === undefined ? "" : selected.id,
    mini,
    unlocked: (app) => app === "werk"
  });

  return {
    Workspace: workspace.Workspace,
    close: workspace.close,
    mini,
    title: selected === undefined ? "Werkzeug" : selected.name
  };
}
