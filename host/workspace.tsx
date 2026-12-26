import { Snackbar } from "ziran/mui/snackbar";
import { View } from "react-native";
import { Button, Typography } from "@mui/material";
import {
  bounds,
  close as finishClose,
  droppedFiles,
  parseJson,
  readData,
  signal
} from "ziran";
import type { Element, Resource } from "ziran";
import { readSystemTheme } from "ziran/theme/system";
import { openEmbedded } from "ziran/embedded-app/embedded";
import type { EmbeddedApp, EmbeddedBroker } from "ziran/embedded-app/embedded";
import { modes } from "ziran/app/protocol";
import { exit } from "ziran/process/process";
import { isObject } from "ziran/json/json";
import { cancelAccount, profileTheme, ProfileScreen } from "waozi/entity/profile";
import type { HomeTool } from "./catalog";
import type { DocumentWrite } from "ziran/storage/client";
import { toolBroker } from "./broker";
import { hostData } from "./data";
import { createHome } from "./home";
import { galleryPreview, galleryService } from "./gallery";
import { authCrypto } from "./auth-crypto";
import { authFiles } from "./auth-files";
import { identity } from "./identity";
import { localKey } from "./local-key";
import { recordsService } from "./record-service";
import { passClipboard } from "./pass-clipboard";
import { cancelPassDevice, passDevice } from "./pass-device";
import { passServices } from "./pass-services";
import { version } from "../version";
import "./workspace.css";

export interface WorkspaceTool {
  id: string;
  name: string;
  artwork?: Resource;
  image?: Resource;
  view?: () => Element;
  save?: () => boolean;
  open?: (broker: EmbeddedBroker) => EmbeddedApp | undefined;
  broker?: EmbeddedBroker;
  documentSession?: StartDocumentSession;
}

export type StartDocumentSession = (
  grant: (token: number, image: Resource | undefined) => boolean
) => DocumentSession;

export interface DocumentSession {
  broker: EmbeddedBroker;
  importDocument: (path: string) => boolean;
  move: (direction: number) => boolean;
  hasNext: () => boolean;
  hasPrevious: () => boolean;
  close: () => void;
}

interface WorkspaceOptions {
  tools: WorkspaceTool[];
  initialTool: string;
  mini: boolean;
  unlocked: (app: string) => boolean;
}

export function createWorkspace(options: WorkspaceOptions) {
  const appearance = profileTheme();
  // A desktop paints filled buttons in its own accent unless the app has another one.
  function ownColor(): string {
    const shown = appearance.result.value;
    const desktop = readSystemTheme();
    return shown.state === "ready" &&
      desktop.state === "ready" &&
      shown.theme.colors.accent !== desktop.theme.colors.accent
      ? " mui-own-primary"
      : "";
  }
  const clipboard = passClipboard();
  const key = localKey();
  const listed: HomeTool[] = [];
  for (let index = 0; index < options.tools.length; index++) {
    const tool = options.tools[index];
    if (tool.artwork !== undefined) {
      listed.push({
        id: tool.id,
        name: tool.name,
        artwork: tool.artwork
      });
    }
  }
  const data = hostData(listed.map((tool) => tool.id));
  const locale = () => readData("entity", "language", 0);
  const active = signal<WorkspaceTool | undefined>(undefined);
  const screen = signal("home");
  const profilePage = signal<Element | undefined>(undefined);
  const problem = signal("");
  const previews = galleryPreview(data.gallery);
  const clockData = data.tool("clock");
  let color = "";
  let clockRead = false;
  function clockColor() {
    if (!clockRead && clockData.ready()) {
      const stored = clockData.read("clock.json");
      if (stored.ok) {
        clockRead = true;
        const value = stored.missing ? undefined : parseJson(stored.text).value;
        const index = isObject(value) ? value.widget : undefined;
        color =
          index === 1
            ? "#cf854d"
            : index === 2
              ? "#61a6eb"
              : index === 3
                ? "#4eb797"
                : "";
      }
    }
    return color;
  }
  function leaveClock() {
    const tool = active.value;
    if (tool?.id === "clock") {
      clockRead = false;
      if (tool.broker) {
        tool.broker("clock-schedule", "leave");
      }
    }
  }
  let child: EmbeddedApp | undefined;
  let waitingForLayout = false;
  let document: DocumentSession | undefined;
  let closeToolServices: (() => void) | undefined;
  let requested = options.initialTool;
  let closing = false;
  // Guests can consume a failed ticket to show an error before the WM closes.
  // Keep the latest attempt per built-in document until a successful retry.
  let writes: { name: string; write?: DocumentWrite }[] = [];
  function rememberWrite(name: string, write: DocumentWrite | undefined): void {
    for (const entry of writes) {
      if (entry.name === name) {
        entry.write = write;
        return;
      }
    }
    writes.push({ name, write });
  }

  const account = identity(key, () => !closing && screen.value !== "profile");
  let closeStarted = -1;
  const closeLimit = 5000;

  function command(
    app: EmbeddedApp,
    mode: number,
    command?: string
  ): string | undefined {
    const reply = app.command(JSON.stringify({ mode, command }));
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
    if (!saved()) {
      problem.value = "Unable to save changes.";
      return false;
    }
    if (child !== undefined) {
      leaveClock();
      child.close();
      child = undefined;
    }
    if (closeToolServices !== undefined) {
      closeToolServices();
      closeToolServices = undefined;
    }
    if (document !== undefined) {
      document.close();
      document = undefined;
    }
    writes = [];
    active.value = undefined;
    screen.value = "home";
    profilePage.value = undefined;
    return true;
  }

  function open(id: string): boolean {
    if (id === "auth" && account.status() !== "done") {
      if (account.status() === "pending") {
        requested = id;
        return false;
      }
      problem.value = "Unable to migrate existing Auth data.";
      return true;
    }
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
          if (tool.view !== undefined) {
            active.value = tool;
            screen.value = "tool";
            return true;
          }
          const pass = tool.id === "pass" ? passServices() : undefined;
          const records =
            tool.id === "auth"
              ? recordsService(account.records, tool.id, key)
              : undefined;
          const authImport = tool.id === "auth" ? authFiles() : undefined;
          const gallery =
            tool.id === "gallery"
              ? galleryService(data.gallery, (token, image) => {
                  return child !== undefined && child.grantImage(token, image);
                }, rememberWrite)
              : undefined;
          const documentSession =
            tool.documentSession === undefined
              ? undefined
              : tool.documentSession((token, image) => {
                  return child !== undefined && child.grantImage(token, image);
                });
          const broker: EmbeddedBroker = (name, request) => {
            if (name === "workbook-document") {
              return documentSession === undefined
                ? undefined
                : documentSession.broker(name, request);
            }
            if (name === "gallery-local-v1") {
              return gallery === undefined
                ? '{"state":"unavailable"}'
                : gallery.call(request);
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
          const toolServices = toolBroker(
            data.tool(tool.id),
            broker,
            tool.image === undefined ? undefined : rememberWrite
          );
          const instance =
            tool.open !== undefined
              ? tool.open(toolServices)
              : tool.image === undefined
                ? undefined
                : openEmbedded(tool.image, toolServices);
          if (instance === undefined) {
            if (pass !== undefined) {
              pass.close();
              cancelPassDevice();
            }
            if (gallery !== undefined) {
              gallery.close();
            }
            if (documentSession !== undefined) {
              documentSession.close();
            }
            problem.value = "Unable to open " + tool.name + ".";
          } else {
            child = instance;
            document = documentSession;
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

  function saved(): boolean {
    const tool = active.value;
    if (tool !== undefined && tool.save !== undefined) {
      return tool.save();
    }
    return child === undefined || command(child, modes.save) !== "failed";
  }

  function release(): void {
    if (child !== undefined) {
      leaveClock();
      child.close();
      child = undefined;
    }
    if (closeToolServices !== undefined) {
      closeToolServices();
      closeToolServices = undefined;
    }
    if (document !== undefined) {
      document.close();
      document = undefined;
    }
    previews.close();
  }

  function flushedOnClose(): boolean {
    if (!saved() || !data.layout.flushed()) {
      return false;
    }
    for (const entry of writes) {
      if (entry.write === undefined || !entry.write.done()) {
        return false;
      }
    }
    return true;
  }

  function closeWindow(): boolean {
    if (closing) {
      return false;
    }
    closing = true;
    account.suspendAuth?.();
    if (flushedOnClose()) {
      release();
      return true;
    }
    closeStarted = -1;
    return false;
  }

  function finishClosing(time: number): void {
    if (closeStarted < 0) {
      closeStarted = time;
    }
    const flushed = flushedOnClose();
    if (flushed || time - closeStarted > closeLimit) {
      release();
      if (!flushed) {
        exit(1);
      }
      finishClose();
    }
  }

  function title(): string {
    const tool = active.value;
    if (tool !== undefined) {
      return tool.name;
    }
    for (let index = 0; index < options.tools.length; index++) {
      if (options.tools[index].id === requested) {
        return options.tools[index].name;
      }
    }
    return "Werkzeug";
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
    const accountChanged = account.poll();
    const themeChanged = appearance.frame(time);
    if (closing) {
      finishClosing(time);
      return true;
    }
    if (requested !== "" && open(requested)) {
      requested = "";
      return true;
    }
    if (child !== undefined && document !== undefined) {
      const files = droppedFiles();
      if (files.length > 0) {
        const saved = command(child, modes.save) !== "failed";
        problem.value =
          saved &&
          document.importDocument(files[0]) &&
          command(child, modes.command, "documentChanged") === "opened"
            ? ""
            : "Unable to open workbook.";
        return true;
      }
    }
    if (
      child !== undefined &&
      waitingForLayout &&
      bounds("werk-tool-content") !== undefined
    ) {
      return true;
    }
    const previewChanged = screen.value === "home" && previews.frame();
    return storageChanged || accountChanged || themeChanged || previewChanged;
  }

  const Home = createHome({
    tools: listed,
    layout: data.layout,
    open: (id) => {
      requested = "";
      open(id);
    },
    profile: () => {
      requested = "";
      if (account.status() === "failed") {
        problem.value = "Unable to migrate existing Werkzeug accounts.";
        return;
      }
      previews.close();
      // Keep Entity's dialogs mounted across account and palette refreshes.
      profilePage.value = (
        <ProfileScreen
          active={() => screen.value === "profile"}
          locale={locale}
          pictureApp="werk"
          unlocked={options.unlocked}
        />
      );
      screen.value = "profile";
      account.suspendAuth?.();
    },
    previews: previews.images,
    clockColor,
    mini: options.mini
  });

  function ToolView() {
    const tool = active.value;
    if (tool !== undefined && tool.view !== undefined) {
      return tool.view();
    }
    const area = bounds("werk-tool-content");
    waitingForLayout = area === undefined;
    return child !== undefined && area !== undefined
      ? (child.view(area) ?? null)
      : null;
  }

  function moveDocument(direction: number) {
    if (child === undefined || document === undefined) {
      return;
    }
    problem.value =
      command(child, modes.save) === "saved" &&
      document.move(direction) &&
      command(child, modes.command, "documentChanged") === "opened"
        ? ""
        : "Unable to switch workbooks.";
  }

  function ToolTitle() {
    const tool = active.value;
    return tool === undefined ? null : (
      <Typography component="h1" variant="h6" className="werk-tool-title">
        {tool.name}
      </Typography>
    );
  }

  function Workspace() {
    return (
      <main
        className={appearance.className() + ownColor() + " werk-workspace"}
        style={appearance.style()}
        onFrame={frame}
        onKeyDown={(event) => {
          if (event.key !== "Escape") {
            return false;
          }
          if (screen.value === "home") {
            if (!data.layout.editing()) {
              return false;
            }
            data.layout.cancel();
            return true;
          }
          back();
          return true;
        }}
      >
        {screen.value === "home" ? (
          <Home />
        ) : (
          <div className="werk-open-screen">
            <View className="werk-open-toolbar" style={{ flexDirection: "row" }}>
              <Button id="werk-back" onClick={back}>
                ‹ Home
              </Button>
              <ToolTitle />
              {document !== undefined && document.hasPrevious() ? (
                <Button onClick={() => moveDocument(-1)}>Previous</Button>
              ) : null}
              {document !== undefined && document.hasNext() ? (
                <Button onClick={() => moveDocument(1)}>Next</Button>
              ) : null}
            </View>
            {screen.value === "profile" ? (
              <div className="werk-profile-content">
                {profilePage.value}
                <p id="werk-about" className="werk-about">
                  Werkzeug {version}
                </p>
              </div>
            ) : (
              <section id="werk-tool-content">
                <ToolView />
              </section>
            )}
          </div>
        )}
        <Snackbar
          id="werk-problem"
          open={() => problem.value !== ""}
          message={() => problem.value}
          autoHideDuration={8000}
          onClose={() => {
            problem.value = "";
          }}
        />
      </main>
    );
  }
  return { Workspace, close: closeWindow, title };
}
