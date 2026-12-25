import type { Element, Resource } from "ziran";
import { argv, exit, writeError } from "ziran/process/process";
import { openEmbeddedFile } from "ziran/embedded-app/embedded";
import type { EmbeddedBroker, ExternalApp } from "ziran/embedded-app/embedded";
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
  image?: Resource;
  view?: () => Element;
  save?: () => boolean;
  broker?: EmbeddedBroker;
  documentSession?: StartDocumentSession;
}

function bundleTool(path: string, taken: string[]): WorkspaceTool | undefined {
  let target: EmbeddedBroker | undefined;
  const first = openEmbeddedFile(
    path,
    (name, request) => (target === undefined ? undefined : target(name, request)),
    taken
  );
  if (first === undefined) {
    return undefined;
  }
  const id = first.identity.id;
  let waiting: ExternalApp | undefined = first;
  return {
    id,
    name: first.identity.name,
    open: (broker) => {
      if (waiting !== undefined) {
        const app = waiting;
        waiting = undefined;
        target = broker;
        return app;
      }
      const app = openEmbeddedFile(path, broker, taken);
      if (app !== undefined && app.identity.id !== id) {
        app.close();
        return undefined;
      }
      return app;
    }
  };
}

export function launchWerkzeug(
  nativeTools: Record<string, NativeTool | undefined> = {}
) {
  const tools: WorkspaceTool[] = [];
  for (let index = 0; index < homeTools.length; index++) {
    const tool = homeTools[index];
    const nativeTool = nativeTools[tool.id];
    const image = nativeTool === undefined ? images[tool.id] : nativeTool.image;
    if (image !== undefined || nativeTool?.view !== undefined) {
      tools.push({
        id: tool.id,
        name: tool.name,
        artwork: tool.artwork,
        image,
        view: nativeTool?.view,
        save: nativeTool?.save,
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
  let bundle: string | undefined;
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
    } else if (arg === "--bundle") {
      bundle = index + 1 < args.length ? args[++index] : "";
    } else if (arg.startsWith("--bundle=")) {
      bundle = arg.slice(9);
    } else if (arg === "--mini") {
      mini = true;
    }
  }

  if (bundle !== undefined) {
    const taken: string[] = [];
    for (let index = 0; index < homeTools.length; index++) {
      taken.push(homeTools[index].id);
    }
    const external = bundle === "" ? undefined : bundleTool(bundle, taken);
    if (external === undefined) {
      writeError("Werkzeug: incompatible app bundle\n");
      exit(1);
    } else {
      tools.push(external);
      direct = true;
      initialTool = external.id;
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
    writeError("Werkzeug: app is unavailable\n");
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
    windowClass: bundle === undefined && selected !== undefined ? "werk-" + selected.id : "werk",
    title: workspace.title
  };
}
