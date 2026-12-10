import { bounds, viewport } from "ziran";
import type { ImageHandle } from "ziran";
import { dragGesture } from "ziran/ui/drag";
import type { DragPoint } from "ziran/ui/drag";
import { now } from "ziran/time/time";
import { ProfilePicture, profilePicture } from "waozi-apps/entity/profile";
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

function rows(tools: HomeTool[], columns: number): HomeTool[][] {
  const result: HomeTool[][] = [];
  for (let index = 0; index < tools.length; index += columns) {
    const row: HomeTool[] = [];
    for (let at = index; at < Math.min(index + columns, tools.length); at++) {
      row.push(tools[at]);
    }
    result.push(row);
  }
  return result;
}

export function createHome(options: HomeOptions) {
  const layout = options.layout;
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

  function EditorRow(props: { entry: DashboardEntry; narrow: boolean; key: string }) {
    const id = props.entry.id;
    const tool = catalog[id];
    return (
      <div
        id={"werk-edit-" + id}
        key={props.key}
        className={props.narrow ? "werk-edit-row werk-edit-narrow" : "werk-edit-row"}
      >
        <div className="werk-edit-name">
          <button
            className={
              drag.moving.value && drag.active.value === id
                ? "werk-grip werk-lifted"
                : "werk-grip"
            }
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
            ≡
          </button>
          <img src={tool.artwork} alt="" className="werk-edit-image" />
          <span>{tool.name}</span>
        </div>
        <div className="werk-modes" role="group" aria-label={tool.name + " on Home"}>
          {modes.map((mode, at) => (
            <button
              key={mode}
              id={"werk-mode-" + id + "-" + mode}
              className={
                props.entry.mode === mode ? "werk-mode mui-filled" : "werk-mode"
              }
              aria-pressed={props.entry.mode === mode}
              disabled={layout.status() === "saving"}
              onClick={() => {
                layout.setMode(id, mode);
              }}
            >
              {labels[at]}
            </button>
          ))}
        </div>
      </div>
    );
  }

  function Tile(props: {
    tool: HomeTool;
    width: number;
    height: number;
    mini: boolean;
    key: string;
  }) {
    const edge = props.mini
      ? Math.max(1, Math.min(84, props.width - 12, props.height - 32))
      : 32;
    return (
      <button
        className="werk-card werk-tile"
        key={props.key}
        id={(props.mini ? "werk-mini-" : "werk-pin-") + props.tool.id}
        style={"width:" + props.width + "px;height:" + props.height + "px"}
        onClick={() => options.open(props.tool.id)}
      >
        <img src={props.tool.artwork} alt="" width={edge} height={edge} />
        <span className="werk-slot-title">{props.tool.name}</span>
      </button>
    );
  }

  function Mini(props: { width: number; height: number }) {
    const grid = tileGrid(props.width, props.height, options.tools.length);
    return (
      <div
        className="werk-home werk-mini"
        style={"height:" + (props.height + 32) + "px"}
      >
        {rows(options.tools, grid.columns).map((row, at) => (
          <div className="werk-row" key={at}>
            {row.map((tool) => (
              <Tile
                tool={tool}
                width={grid.width}
                height={grid.height}
                mini={true}
                key={tool.id}
              />
            ))}
          </div>
        ))}
      </div>
    );
  }

  function Home() {
    const view = viewport();
    if (options.mini) {
      return <Mini width={view.width - 32} height={view.height - 32} />;
    }
    const margin = view.width < 360 ? 12 : 20;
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
          <h1>Werkzeug</h1>
          {editing ? (
            <div className="werk-top-actions">
              <button
                id="werk-cancel"
                disabled={layout.status() === "saving"}
                onClick={() => layout.cancel()}
              >
                Cancel
              </button>
              <button
                id="werk-save"
                className="mui-filled"
                disabled={layout.status() === "saving"}
                onClick={() => {
                  layout.save();
                }}
              >
                Done
              </button>
            </div>
          ) : (
            <div className="werk-top-actions">
              <button
                id="werk-edit"
                className="werk-top-icon"
                aria-label="Edit Home"
                title="Edit Home"
                onClick={() => layout.begin()}
              >
                <span aria-hidden={true}>✎</span>
              </button>
              <button
                id="werk-profile"
                className="werk-top-icon"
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
          <p
            className="werk-status"
            role="status"
            when={layout.status() !== "" && layout.status() !== "saved"}
          >
            {layout.status()}
          </p>
          {editing ? (
            <div id="werk-home-editor" className="werk-editor">
              {entries.map((entry) => (
                <EditorRow entry={entry} narrow={width < 390} key={entry.id} />
              ))}
            </div>
          ) : (
            <div id="werk-dashboard" className="werk-dashboard">
              {rows(widgets, columns).map((row, at) => (
                <div className="werk-row" key={at}>
                  {row.map((tool) => (
                    <HomeWidget
                      tool={tool}
                      seconds={seconds}
                      open={options.open}
                      width={cardWidth}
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
          {rows(pins, pinColumns).map((row, at) => (
            <div className="werk-row" key={at}>
              {row.map((tool) => (
                <Tile
                  tool={tool}
                  width={pinWidth}
                  height={80}
                  mini={false}
                  key={tool.id}
                />
              ))}
            </div>
          ))}
        </nav>
      </section>
    );
  }

  return Home;
}
