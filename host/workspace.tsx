import { bounds, parseJson, readData, signal } from "ziran";
import type { Resource } from "ziran";
import { openEmbedded } from "ziran/embedded-app/embedded";
import type { EmbeddedApp, EmbeddedBroker } from "ziran/embedded-app/embedded";
import { modes } from "ziran/app/protocol";
import { isObject } from "ziran/json/json";
import { systemTheme } from "ziran/mui/system";
import {
  cancelAccount,
  ProfileScreen,
  startStandaloneAccounts
} from "waozi-apps/entity/profile";
import type { HomeTool } from "./catalog";
import { toolBroker } from "./broker";
import { hostData } from "./data";
import { createHome } from "./home";
import { galleryPreview, galleryService } from "./gallery";
import { authCrypto } from "./auth-crypto";
import { authFiles } from "./auth-files";
import { localKey } from "./local-key";
import { recordsService } from "./record-service";
import { passClipboard } from "./pass-clipboard";
import { cancelPassDevice, passDevice } from "./pass-device";
import { passServices } from "./pass-services";
import "./workspace.css";

export interface WorkspaceTool extends HomeTool {
  image: Resource;
  broker?: EmbeddedBroker;
}

interface WorkspaceOptions {
  tools: WorkspaceTool[];
  initialTool: string;
  mini: boolean;
  unlocked: (app: string) => boolean;
}

export function createWorkspace(options: WorkspaceOptions) {
  const appearance = systemTheme();
  const clipboard = passClipboard();
  const key = localKey();
  const data = hostData(options.tools.map((tool) => tool.id));
  const pollAccounts = startStandaloneAccounts();
  const locale = () => readData("entity", "language", 0);
  const active = signal<WorkspaceTool | undefined>(undefined);
  const screen = signal("home");
  const problem = signal("");
  const previews = galleryPreview(data.gallery);
  let child: EmbeddedApp | undefined;
  let closeToolServices: (() => void) | undefined;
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
    if (closeToolServices !== undefined) {
      closeToolServices();
      closeToolServices = undefined;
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
          previews.close();
          const pass = tool.id === "pass" ? passServices() : undefined;
          const records =
            tool.id === "auth" ? recordsService(data.records, tool.id, key) : undefined;
          const authImport = tool.id === "auth" ? authFiles() : undefined;
          const gallery =
            tool.id === "gallery"
              ? galleryService(data.gallery, (token, image) => {
                  return child !== undefined && child.grantImage(token, image);
                })
              : undefined;
          const broker: EmbeddedBroker = (name, request) => {
            if (name === "gallery-local-v1") {
              return gallery === undefined ? undefined : gallery.call(request);
            }
            if (name === "werkzeug-records") {
              return records === undefined ? undefined : records(request);
            }
            if (name === "auth-crypto") {
              return records === undefined ? undefined : authCrypto(request);
            }
            if (name === "auth-import") {
              return authImport === undefined ? undefined : authImport.call(request);
            }
            if (name === "auth-clipboard") {
              if (records === undefined || request.length > 512) {
                return undefined;
              }
              const parsed = parseJson(request);
              return parsed.ok && isObject(parsed.value)
                ? clipboard.auth(parsed.value)
                : undefined;
            }
            if (name === "crypto") {
              return pass === undefined ? undefined : pass.derive(request);
            }
            if (name === "pass-actions") {
              if (pass === undefined || request.length > 8500) {
                return undefined;
              }
              const parsed = parseJson(request);
              if (!parsed.ok || !isObject(parsed.value)) {
                return undefined;
              }
              const action = parsed.value.command;
              return action === "copy" || action === "copy-status"
                ? clipboard.call(parsed.value)
                : passDevice(parsed.value);
            }
            return tool.broker === undefined ? undefined : tool.broker(name, request);
          };
          const instance = openEmbedded(
            tool.image,
            toolBroker(data.tool(tool.id), broker)
          );
          if (instance === undefined) {
            if (pass !== undefined) {
              pass.close();
              cancelPassDevice();
            }
            if (gallery !== undefined) {
              gallery.close();
            }
            problem.value = "Unable to open " + tool.name + ".";
          } else {
            child = instance;
            if (pass !== undefined) {
              closeToolServices = () => {
                pass.close();
                cancelPassDevice();
              };
            } else if (gallery !== undefined) {
              closeToolServices = gallery.close;
            } else if (authImport !== undefined) {
              closeToolServices = authImport.close;
            }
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
    clipboard.frame();
    const storageChanged = data.frame();
    const accountChanged = pollAccounts();
    const themeChanged = appearance.frame(time);
    if (requested !== "" && open(requested)) {
      requested = "";
      return true;
    }
    const previewChanged = screen.value === "home" && previews.frame();
    return storageChanged || accountChanged || themeChanged || previewChanged;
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
      previews.close();
      screen.value = "profile";
    },
    previews: previews.images,
    mini: options.mini
  });

  function ToolView() {
    const area = bounds("werk-tool-content");
    return child !== undefined && area !== undefined
      ? (child.view(area) ?? null)
      : null;
  }

  function ToolTitle() {
    const tool = active.value;
    return tool === undefined ? null : <h1>{tool.name}</h1>;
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
                  pictureApp="werk"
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
