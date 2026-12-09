import { parseJson, readData, signal } from "ziran";
import type { ImageHandle, Resource } from "ziran";
import { bounds } from "ziran/ui";
import { openEmbedded } from "../../../../modules/embedded-app/embedded";
import type {
  EmbeddedApp,
  EmbeddedBroker
} from "../../../../modules/embedded-app/embedded";
import { modes } from "../../../../modules/app/protocol";
import { isObject } from "../../../../modules/json/json";
import { systemTheme } from "../../../../modules/mui/system";
import { ProfileScreen } from "../../entity/screens/profile";
import { startStandaloneAccounts } from "../../entity/account/standalone";
import { cancelAccount } from "../../entity/account/state";
import type { HomeTool } from "./catalog";
import { toolBroker } from "./broker";
import { hostData } from "./data";
import { createHome } from "./home";
import "./workspace.css";

export interface WorkspaceTool extends HomeTool {
  image: Resource;
  broker?: EmbeddedBroker;
}

interface WorkspaceOptions {
  tools: WorkspaceTool[];
  initialTool: string;
  mini: boolean;
  previews: () => ImageHandle[];
  unlocked: (app: string) => boolean;
}

export function createWorkspace(options: WorkspaceOptions) {
  const appearance = systemTheme();
  const data = hostData(options.tools.map((tool) => tool.id));
  const pollAccounts = startStandaloneAccounts();
  const locale = () => readData("entity", "language", 0);
  const active = signal<WorkspaceTool | undefined>(undefined);
  const screen = signal("home");
  const problem = signal("");
  let child: EmbeddedApp | undefined;
  let requested = options.initialTool;

  function command(app: EmbeddedApp, mode: number): string | undefined {
    const reply = app.command(JSON.stringify({ mode }));
    if (reply === undefined) {
      return undefined;
    }
    const result = parseJson(reply);
    if (result.ok && isObject(result.value) && typeof result.value.reply === "string") {
      return result.value.reply;
    }
    return undefined;
  }

  function detach(): boolean {
    if (child !== undefined) {
      if (command(child, modes.save) === "failed") {
        problem.value = "Unable to save changes.";
        return false;
      }
      child.close();
      child = undefined;
    }
    active.value = undefined;
    screen.value = "home";
    return true;
  }

  function open(id: string): boolean {
    if (id === "pass" && data.migration() !== "done") {
      if (data.migration() === "pending") {
        requested = id;
        return false;
      }
      problem.value = "Unable to migrate existing Pass data.";
      return true;
    }
    for (let index = 0; index < options.tools.length; index++) {
      const tool = options.tools[index];
      if (tool.id === id) {
        if (detach()) {
          problem.value = "";
          const instance = openEmbedded(
            tool.image,
            toolBroker(data.tool(tool.id), tool.broker)
          );
          if (instance === undefined) {
            problem.value = "Unable to open " + tool.name + ".";
          } else {
            child = instance;
            active.value = tool;
            screen.value = "tool";
          }
        }
        return true;
      }
    }
    return true;
  }

  function back() {
    requested = "";
    problem.value = "";
    if (child !== undefined && command(child, modes.back) === "handled") {
      return;
    }
    if (screen.value === "profile") {
      cancelAccount();
    }
    detach();
  }

  function frame(time: number): boolean {
    const storageChanged = data.frame();
    const accountChanged = pollAccounts();
    const themeChanged = appearance.frame(time);
    if (requested !== "" && open(requested)) {
      requested = "";
      return true;
    }
    return storageChanged || accountChanged || themeChanged;
  }

  const Home = createHome({
    tools: options.tools,
    layout: data.layout,
    open: (id) => {
      requested = "";
      open(id);
    },
    profile: () => {
      requested = "";
      screen.value = "profile";
    },
    previews: options.previews,
    mini: options.mini
  });

  function ToolView() {
    const area = bounds("werk-tool-content");
    return child !== undefined && area !== undefined ? child.view(area) : undefined;
  }

  function ToolTitle() {
    const tool = active.value;
    return tool === undefined ? undefined : <h1>{tool.name}</h1>;
  }

  function Workspace() {
    return (
      <main
        className={appearance.className() + " werk-workspace"}
        style={appearance.style()}
        onFrame={frame}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || screen.value === "home") {
            return false;
          }
          back();
          return true;
        }}
      >
        {screen.value === "home" ? (
          <Home />
        ) : (
          <div className="werk-open-screen">
            <header className="werk-open-toolbar">
              <button id="werk-back" onClick={back}>
                Home
              </button>
              <ToolTitle />
            </header>
            {screen.value === "profile" ? (
              <div className="werk-profile-content">
                <ProfileScreen
                  active={() => screen.value === "profile"}
                  locale={locale}
                  unlocked={options.unlocked}
                />
              </div>
            ) : (
              <section id="werk-tool-content">
                <ToolView />
              </section>
            )}
          </div>
        )}
        <p className="werk-workspace-error" role="alert" when={problem.value !== ""}>
          {problem.value}
        </p>
      </main>
    );
  }
  return Workspace;
}
