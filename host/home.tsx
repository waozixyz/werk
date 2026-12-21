import { Snackbar } from "ziran/mui/snackbar";
import { Typography, Button, ButtonBase } from "@mui/material";
import { appRows } from "../../apps/catalog";
import { appTiles } from "../../apps/tiles";
import { bounds, signal, viewport } from "ziran";
import type { ImageHandle } from "ziran";
import { dragGesture } from "ziran/ui/drag";
import type { DragPoint } from "ziran/ui/drag";
import { now } from "ziran/time/time";
import { ProfilePicture, profilePicture } from "waozi/entity/profile";
import type { HomeTool } from "./catalog";
import { hidden, pinned, widget } from "./dashboard";
import type { DashboardEntry, DashboardState } from "./dashboard";
import { HomeWidget } from "./home-widgets";
import "./home.css";

interface HomeOptions {
  tools: HomeTool[];
  layout: DashboardState;
  open: (id: string) => void;
  profile: () => void;
  previews: () => ImageHandle[];
  clockColor: () => string;
  mini: boolean;
}

interface TileGrid {
  columns: number;
  width: number;
  height: number;
}

function tileGrid(width: number, height: number, count: number): TileGrid {
  let best = 0;
  let columns = 1;
  for (let choice = 1; choice <= count; choice++) {
    const rows = Math.ceil(count / choice);
    const w = (width - 12 * (choice - 1)) / choice;
    const h = (height - 12 * (rows - 1)) / rows;
    const shape = Math.min(w, h) / Math.max(w, h);
    if (w > 0 && h > 0 && shape > best) {
      columns = choice;
      best = shape;
    }
  }
  const rows = Math.max(1, Math.ceil(count / columns));
  return {
    columns,
    width: Math.max(
      1,
      Math.min(240, Math.floor((width - 12 * (columns - 1)) / columns))
    ),
    height: Math.max(1, Math.min(240, Math.floor((height - 12 * (rows - 1)) / rows)))
  };
}

export function createHome(options: HomeOptions) {
  const layout = options.layout;
  const placement = signal("");
  const modes = [widget, pinned, hidden];
  const labels = ["Widget", "Pinned", "Hidden"];
  const catalog: Record<string, HomeTool> = {};
  for (let at = 0; at < options.tools.length; at++) {
    const tool = options.tools[at];
    catalog[tool.id] = tool;
  }

  let seconds = now();
  let minute = Math.floor(seconds / 60);
  function reorder(id: string, point: DragPoint) {
    const area = bounds("werk-home-editor");
    if (!area || point.x < area.x || point.x >= area.x + area.width) {
      return;
    }
    const entries = layout.entries();
    let from = -1;
    let to = entries.length - 1;
    let found = false;
    for (let at = 0; at < entries.length; at++) {
      const entry = entries[at];
      if (entry.id === id) {
        from = at;
      }
      const box = bounds("werk-edit-" + entry.id);
      if (!found && box && point.y < box.y + box.height) {
        to = at;
        found = true;
      }
    }
    if (from >= 0) {
      layout.move(id, to - from);
    }
  }

  const drag = dragGesture({
    handle: true,
    tap: () => {},
    move: () => {},
    drop: reorder,
    edge: () => {
      const area = bounds("werk-home-editor");
      return area
        ? { top: area.y, bottom: area.y + area.height }
        : { top: 0, bottom: viewport().height };
    }
  });

  function frame(time: number): boolean {
    const polled = layout.poll();
    const dragged = drag.frame(time);
    const current = now();
    const nextMinute = Math.floor(current / 60);
    if (nextMinute !== minute) {
      seconds = current;
      minute = nextMinute;
      return true;
    }
    return polled || dragged;
  }

  function byMode(entries: DashboardEntry[], mode: number): HomeTool[] {
    const tools: HomeTool[] = [];
    for (let at = 0; at < entries.length; at++) {
      const entry = entries[at];
      if (entry.mode === mode && catalog[entry.id]) {
        tools.push(catalog[entry.id]);
      }
    }
    return tools;
  }

  function EditorRow(props: { entry: DashboardEntry; key: string }) {
    const id = props.entry.id;
    const tool = catalog[id];
    const expanded = placement.value === id;
    const selected = props.entry.mode;
    const label =
      selected === widget ? "Widget" : selected === pinned ? "Pinned" : "Hidden";
    return (
      <div id={"werk-edit-" + id} key={props.key} className="werk-edit-item">
        <div
          className={
            drag.moving.value && drag.active.value === id
              ? "werk-edit-row werk-lifted"
              : "werk-edit-row"
          }
        >
          <ButtonBase
            type="button"
            className="werk-grip"
            disabled={layout.status() === "saving"}
            aria-label={"Reorder " + tool.name}
            title={"Reorder " + tool.name + " (Alt + Up or Down)"}
            onPointerDown={(event) => drag.start(id, event)}
            onPointerMove={drag.move}
            onPointerUp={drag.release}
            onPointerCancel={drag.cancel}
            onClick={(event) => drag.click(id, event)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && drag.active.value !== "") {
                drag.cancel();
                return true;
              }
              if (
                event.altKey &&
                (event.key === "ArrowUp" || event.key === "ArrowDown")
              ) {
                return layout.move(id, event.key === "ArrowUp" ? -1 : 1);
              }
              return false;
            }}
          >
            <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden={true}>
              <path
                d="M7 5H7.1M13 5H13.1M7 10H7.1M13 10H13.1M7 15H7.1M13 15H13.1"
                stroke="currentColor"
                stroke-width={3}
                stroke-linecap="round"
              />
            </svg>
          </ButtonBase>
          <img src={tool.artwork} alt="" className="werk-edit-image" />
          <span className="werk-edit-name">{tool.name}</span>
          <ButtonBase
            id={"werk-placement-" + id}
            type="button"
            className="werk-placement"
            aria-label={tool.name + " on Home, " + label}
            aria-expanded={expanded}
            disabled={layout.status() === "saving"}
            onClick={() => {
              placement.value = expanded ? "" : id;
            }}
          >
            <span>{label}</span>
            <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden={true}>
              <path
                d={expanded ? "M4 10L8 6L12 10" : "M4 6L8 10L12 6"}
                fill="none"
                stroke="currentColor"
                stroke-width={1.8}
                stroke-linecap="round"
              />
            </svg>
          </ButtonBase>
        </div>
        {expanded ? (
          <div className="werk-modes" role="group" aria-label={tool.name + " on Home"}>
            {modes.map((mode, at) => (
              <ButtonBase
                type="button"
                key={mode}
                id={"werk-mode-" + id + "-" + mode}
                className="werk-mode"
                aria-pressed={selected === mode}
                disabled={layout.status() === "saving"}
                onClick={() => {
                  layout.setMode(id, mode);
                  placement.value = "";
                }}
              >
                {labels[at]}
              </ButtonBase>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  function tools(
    items: HomeTool[],
    columns: number,
    width: number,
    height: number,
    mini: boolean
  ) {
    const edge = mini ? Math.max(1, Math.min(84, width - 12, height - 32)) : 32;
    return appTiles({
      items,
      columns,
      prefix: mini ? "werk-mini-" : "werk-pin-",
      rowClass: "werk-row",
      buttonClass: "werk-card werk-tile",
      style: "width:" + width + "px;height:" + height + "px",
      open: options.open,
      content: (item) => [
        <img src={catalog[item.id].artwork} alt="" width={edge} height={edge} />,
        <span className="werk-slot-title">{item.name}</span>
      ]
    });
  }

  function Mini(props: { width: number; height: number }) {
    const grid = tileGrid(props.width, props.height, options.tools.length);
    return (
      <div
        className="werk-home werk-mini"
        style={"height:" + (props.height + 32) + "px"}
      >
        {tools(options.tools, grid.columns, grid.width, grid.height, true)}
      </div>
    );
  }

  function Home() {
    const view = viewport();
    if (options.mini) {
      return <Mini width={view.width - 32} height={view.height - 32} />;
    }
    const margin = view.width < 360 ? 12 : 16;
    const width = Math.max(1, Math.min(1100, Math.floor(view.width - 2 * margin)));
    const columns = width < 300 ? 1 : width < 600 ? 2 : width < 900 ? 3 : 4;
    const cardWidth = Math.floor((width - 12 * (columns - 1)) / columns);
    const editing = layout.editing();
    const entries = layout.entries();
    const widgets = byMode(entries, widget);
    const pins = byMode(entries, pinned);
    const pinColumns = Math.max(
      1,
      Math.min(pins.length, Math.floor((width + 12) / 76))
    );
    const pinWidth = Math.min(
      112,
      Math.floor((width - 12 * (pinColumns - 1)) / pinColumns)
    );
    const previews = options.previews();
    return (
      <section
        className="werk-home"
        style={"height:" + view.height + "px"}
        onFrame={frame}
      >
        <header className="werk-top-bar" style={"width:" + width + "px"}>
          <Typography variant="h5" component="h1">
            {editing ? "Edit Home" : "Werkzeug"}
          </Typography>
          {editing ? (
            <div className="werk-top-actions">
              <Button
                id="werk-cancel"
                disabled={layout.status() === "saving"}
                onClick={() => layout.cancel()}
              >
                Cancel
              </Button>
              <Button
                id="werk-save"
                variant="contained"
                disabled={layout.status() === "saving"}
                onClick={() => {
                  layout.save();
                }}
              >
                Done
              </Button>
            </div>
          ) : (
            <div className="werk-top-actions">
              <button
                id="werk-edit"
                className="werk-top-icon mui-text"
                aria-label="Edit Home"
                title="Edit Home"
                onClick={() => {
                  placement.value = "";
                  layout.begin();
                }}
              >
                <span className="werk-edit-label">Edit</span>
              </button>
              <button
                id="werk-profile"
                className="werk-top-icon mui-text"
                aria-label="Profile"
                title="Profile"
                onClick={options.profile}
              >
                <ProfilePicture
                  choice={() => profilePicture("werk")}
                  size={36}
                  label={() => ""}
                  avatar={true}
                />
              </button>
            </div>
          )}
        </header>
        <div className="werk-home-body" style={"width:" + width + "px"}>
          <Snackbar
            id="werk-layout-status"
            open={() =>
              layout.status() !== "" &&
              layout.status() !== "saved" &&
              layout.status() !== "saving"
            }
            message={layout.status}
            autoHideDuration={8000}
            onClose={layout.dismiss}
          />
          {editing ? (
            <div className="werk-layout-settings">
              <p className="werk-instructions">
                Drag to reorder. Tap a label to pin or hide an app.
              </p>
              <div id="werk-home-editor" className="werk-editor">
                {entries.map((entry) => (
                  <EditorRow entry={entry} key={entry.id} />
                ))}
              </div>
            </div>
          ) : (
            <div id="werk-dashboard" className="werk-dashboard">
              {appRows(widgets, columns).map((row) => (
                <div className="werk-row" key={row[0].id}>
                  {row.map((tool) => (
                    <HomeWidget
                      tool={catalog[tool.id]}
                      seconds={seconds}
                      open={options.open}
                      width={cardWidth}
                      clockColor={tool.id === "clock" ? options.clockColor() : ""}
                      previews={previews}
                      key={tool.id}
                    />
                  ))}
                </div>
              ))}
              <div
                className="werk-empty"
                when={widgets.length === 0 && pins.length === 0}
              >
                <h2>Your home is clear</h2>
                <p>Use Edit to add widgets or pin tools.</p>
              </div>
            </div>
          )}
        </div>
        <nav
          className="werk-pins"
          aria-label="Pinned tools"
          when={!editing && pins.length > 0}
        >
          {tools(pins, pinColumns, pinWidth, 80, false)}
        </nav>
      </section>
    );
  }

  return Home;
}
