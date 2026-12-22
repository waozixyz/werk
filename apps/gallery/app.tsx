import { Snackbar } from "ziran/mui/snackbar";
import { ButtonBase, Button, Typography } from "@mui/material";
import { parseJson, signal } from "ziran";
import type { ImageHandle } from "ziran";
import { service } from "ziran";
import { viewport } from "ziran";
import type { PointerEvent } from "ziran";
import { modes } from "ziran/app/protocol";
import { isObject } from "ziran/json/json";
import "./gallery.css";

interface Entry {
  name: string;
  folder: boolean;
  index: number;
}

interface Listing {
  title: string;
  depth: number;
  limited: boolean;
  entries: Entry[];
}

interface Photo {
  state: string;
  token: number;
  reason: string;
  width: number;
  height: number;
  handle?: ImageHandle;
}

interface Area {
  width: number;
  height: number;
}

const native = service("gallery-local-v1");
const folder = signal<Listing>({ title: "", depth: 0, limited: false, entries: [] });
const status = signal("");
const pending = signal("list");
const available = signal(true);
const selected = signal(-1);
const photo = signal<Photo | undefined>(undefined);
const images = signal<(Photo | undefined)[]>([]);
const offset = signal(0);
const zoom = signal(1);
const panX = signal(0);
const panY = signal(0);
const size = signal<Area>({ width: 350, height: 450 });
let previousFirst = -1;
let previousEnd = -1;
let activeTokens: number[] = [];
let drag:
  | { x: number; y: number; startX: number; startY: number; startOffset: number }
  | undefined;
let ignoreClick = false;

/** A host without local folders answers "unavailable"; silence is a failure. */
function host(fields: Record<string, unknown>): Record<string, unknown> {
  const result = native(JSON.stringify(fields));
  if (result !== undefined) {
    const parsed = parseJson(result);
    if (parsed.ok && isObject(parsed.value)) {
      return parsed.value;
    }
  }
  return { state: "failed" };
}

function issue(reason: unknown): string {
  if (reason === "size") {
    return "Image exceeds the viewing limit of 64 MiB or 32 megapixels.";
  }
  if (reason === "format") {
    return "Cannot decode image. Retry or choose another photo.";
  }
  return "Cannot read image. Retry or refresh the folder.";
}

function loadPhoto(index: number, preview: boolean, cover: number): Photo {
  return decodePhoto(
    host({ op: "image", index, preview, cover: cover >= 0 ? cover : undefined }),
    -1
  );
}

function decodePhoto(result: Record<string, unknown>, token: number): Photo {
  const key = typeof result.token === "number" ? result.token : token;
  const handle =
    result.state === "ready" && typeof result.mime === "string" && key >= 0
      ? { __ziranImage: key, mime: result.mime }
      : undefined;
  return {
    token: key,
    state: String(result.state),
    reason: typeof result.reason === "string" ? result.reason : "",
    width: typeof result.width === "number" ? result.width : 0,
    height: typeof result.height === "number" ? result.height : 0,
    handle
  };
}

function discardGrid(): void {
  for (let i = 0; i < activeTokens.length; i++) {
    host({ op: "release", token: activeTokens[i] });
  }
  activeTokens = [];
  images.value = [];
  previousFirst = -1;
  previousEnd = -1;
}

function listing(result: Record<string, unknown>): void {
  if (result.state === "pending" || result.state === "listing") {
    pending.value = "list";
    return;
  }
  const choosing = pending.value === "choice";
  pending.value = "";
  if (
    result.state === "ready" &&
    typeof result.title === "string" &&
    typeof result.depth === "number" &&
    Array.isArray(result.entries)
  ) {
    let entries: Entry[] = [];
    const amounts = result.entries;
    for (let i = 0; i < amounts.length; i++) {
      const item: unknown = amounts[i];
      if (
        isObject(item) &&
        typeof item.name === "string" &&
        typeof item.folder === "boolean"
      ) {
        entries.push({ name: item.name, folder: item.folder, index: i });
      }
    }
    discardGrid();
    folder.value = {
      title: result.title,
      depth: result.depth,
      limited: result.limited === true,
      entries
    };
    offset.value = 0;
    status.value =
      result.limited === true ? "Showing the first 512 items by name." : "";
  } else if (result.state === "unavailable") {
    available.value = false;
  } else if (result.state === "failed") {
    status.value = choosing
      ? "Could not choose a folder. Please try again."
      : "Could not open your photos. Please try again.";
  } else if (result.state === "cancelled") {
    status.value = "";
  } else if (result.state === "error") {
    status.value =
      result.reason === "save"
        ? "Could not save this selection. Your previous folder is unchanged."
        : "Cannot open this folder. Choose it again or refresh.";
  }
}

function choose(): void {
  const result = host({ op: "choose" });
  if (result.state === "pending") {
    pending.value = "choice";
    status.value = "Choose a local folder in the system window.";
  } else {
    listing(result);
  }
}

function navigate(op: string, index: number): void {
  discardGrid();
  listing(host({ op, index }));
}

function updatePreview(token: number, entry: Entry, cover: number): void {
  if (images.value[token] === undefined) {
    while (images.value.length < token) {
      images.value.push(undefined);
    }
    images.value[token] = loadPhoto(entry.index, true, cover);
  }
}

function measures(): {
  columns: number;
  tile: number;
  row: number;
  height: number;
  max: number;
} {
  const width = size.value.width;
  const height = Math.max(72, size.value.height - 127);
  const columns = Math.min(8, Math.max(2, Math.floor(width / 150)));
  const tile = Math.floor((width - (columns - 1) * 8) / columns);
  const row = tile + 46;
  const max = Math.max(
    0,
    Math.ceil(folder.value.entries.length / columns) * row - height
  );
  return { columns, tile, row, height, max };
}

function firstRow(): number {
  const box = measures();
  return Math.floor(offset.value / box.row);
}

function renderEnd(): number {
  const box = measures();
  return Math.min(
    folder.value.entries.length,
    Math.ceil((offset.value + box.height) / box.row) * box.columns
  );
}

function previewFrame(): boolean {
  const box = measures();
  const first = firstRow() * box.columns;
  const end = renderEnd();
  let changed = first !== previousFirst || end !== previousEnd;
  if (changed) {
    const before = activeTokens;
    const now: number[] = [];
    const visible: Record<string, boolean> = {};
    const rows = folder.value.entries;
    for (let i = first; i < end; i++) {
      const entry = rows[i];
      const base = entry.index * 5;
      if (entry.folder) {
        for (let slot = 0; slot < 4; slot++) {
          now.push(base + 1 + slot);
          visible[String(base + 1 + slot)] = true;
        }
      } else {
        now.push(base);
        visible[String(base)] = true;
      }
    }
    for (let i = 0; i < before.length; i++) {
      const token = before[i];
      if (visible[String(token)] !== true) {
        host({ op: "release", token });
        images.value[token] = undefined;
      }
    }
    for (let i = first; i < end; i++) {
      const entry = rows[i];
      const base = entry.index * 5;
      if (entry.folder) {
        for (let slot = 0; slot < 4; slot++) {
          updatePreview(base + slot + 1, entry, slot);
        }
      } else {
        updatePreview(base, entry, -1);
      }
    }
    activeTokens = now;
    previousFirst = first;
    previousEnd = end;
  }
  for (let i = 0; i < activeTokens.length; i++) {
    const token = activeTokens[i];
    const image = images.value[token];
    if (image !== undefined && (image.state === "pending" || image.state === "ready")) {
      const result = decodePhoto(host({ op: "poll", token }), token);
      if (image.state !== result.state) {
        images.value[token] = result;
        changed = true;
      }
    }
  }
  return changed;
}

function scale(delta: number): void {
  const next = Math.min(4, Math.max(1, zoom.value + delta));
  zoom.value = next;
  const area = photoArea(photo.value);
  panX.value = Math.floor(area.maxX / 2);
  panY.value = Math.floor(area.maxY / 2);
}

function open(index: number): void {
  const entry = folder.value.entries[index];
  if (entry === undefined) {
    return;
  }
  if (entry.folder) {
    navigate("enter", entry.index);
  } else {
    discardGrid();
    selected.value = index;
    photo.value = loadPhoto(entry.index, false, -1);
    scale(1 - zoom.value);
  }
}

function near(step: number): number {
  const rows = folder.value.entries;
  let i = selected.value + step;
  while (i >= 0 && i < rows.length) {
    if (!rows[i].folder) {
      return i;
    }
    i += step;
  }
  return -1;
}

function leave(): void {
  const current = photo.value;
  if (current !== undefined && current.token >= 0) {
    host({ op: "release", token: current.token });
  }
  photo.value = undefined;
  selected.value = -1;
}

function frame(): boolean {
  const area = viewport();
  const width = Math.max(160, Math.floor(area.width) - 24);
  const height = Math.max(240, Math.floor(area.height) - 18);
  let changed = width !== size.value.width || height !== size.value.height;
  if (changed) {
    size.value = { width, height };
    offset.value = Math.min(offset.value, measures().max);
    pan(0, 0);
  }
  if (pending.value !== "") {
    const operation = pending.value;
    const result = host({ op: operation });
    if (result.state !== "pending") {
      listing(result);
      changed = true;
    }
  }
  const current = photo.value;
  if (
    current !== undefined &&
    (current.state === "pending" || current.state === "ready")
  ) {
    const next = decodePhoto(host({ op: "poll", token: current.token }), current.token);
    if (current.state !== next.state) {
      photo.value = next;
      changed = true;
    }
  }
  if (selected.value < 0 && pending.value === "" && previewFrame()) {
    changed = true;
  }
  return changed;
}

function scrollGrid(change: number): boolean {
  const next = Math.min(measures().max, Math.max(0, offset.value + Math.round(change)));
  if (offset.value === next) {
    return false;
  }
  offset.value = next;
  return true;
}

function viewerWidth(): number {
  return size.value.width;
}

function viewerHeight(): number {
  return Math.max(72, size.value.height - 140);
}

function photoArea(current: Photo | undefined) {
  const width = viewerWidth();
  const height = viewerHeight();
  const sourceWidth =
    current === undefined || current.width <= 0 ? width : current.width;
  const sourceHeight =
    current === undefined || current.height <= 0 ? height : current.height;
  const scale = Math.min(width / sourceWidth, height / sourceHeight) * zoom.value;
  const scaledWidth = Math.round(sourceWidth * scale);
  const scaledHeight = Math.round(sourceHeight * scale);
  return {
    scale,
    sourceWidth,
    sourceHeight,
    width: Math.min(scaledWidth, width),
    height: Math.min(scaledHeight, height),
    left: Math.max(0, Math.floor((width - scaledWidth) / 2)),
    top: Math.max(0, Math.floor((height - scaledHeight) / 2)),
    maxX: Math.max(0, scaledWidth - width),
    maxY: Math.max(0, scaledHeight - height)
  };
}

function pan(x: number, y: number): void {
  const area = photoArea(photo.value);
  panX.value = Math.min(area.maxX, Math.max(0, panX.value + Math.round(x)));
  panY.value = Math.min(area.maxY, Math.max(0, panY.value + Math.round(y)));
}

function startDrag(event: PointerEvent): void {
  ignoreClick = false;
  drag = {
    x: event.clientX,
    y: event.clientY,
    startX: panX.value,
    startY: panY.value,
    startOffset: offset.value
  };
}

function moveDrag(event: PointerEvent): boolean {
  const start = drag;
  if (start === undefined) {
    return false;
  }
  const x = start.x - event.clientX;
  const y = start.y - event.clientY;
  if (!ignoreClick && Math.abs(x) + Math.abs(y) < 8) {
    return false;
  }
  ignoreClick = true;
  if (selected.value >= 0) {
    pan(start.startX + x - panX.value, start.startY + y - panY.value);
  } else {
    scrollGrid(start.startOffset + y - offset.value);
  }
  return true;
}

function endDrag(): void {
  drag = undefined;
}

function Thumbnail({ token, size }: { token: number; size: number }) {
  const state = images.value[token];
  const handle = state === undefined ? undefined : state.handle;
  return handle === undefined ? null : (
    <img src={handle} alt="" style={"width:" + size + "px;height:" + size + "px"} />
  );
}

function AlbumCover({ index, width }: { index: number; width: number }) {
  const base = index * 5;
  const edge = Math.floor((width - 4) / 2);
  return (
    <div className="gallery-cover" style={"height:" + width + "px"}>
      <div className="gallery-cover-row">
        <Thumbnail token={base + 1} size={edge} />
        <Thumbnail token={base + 2} size={edge} />
      </div>
      <div className="gallery-cover-row">
        <Thumbnail token={base + 3} size={edge} />
        <Thumbnail token={base + 4} size={edge} />
      </div>
    </div>
  );
}

function Card({ entry, index, tile }: { entry: Entry; index: number; tile: number }) {
  const edge = tile - 8;
  return (
    <ButtonBase
      className="gallery-card"
      key={entry.index}
      title={entry.name}
      aria-label={entry.name}
      disabled={pending.value !== ""}
      style={"width:" + tile + "px;height:" + (tile + 38) + "px"}
      onClick={(event) => {
        if (ignoreClick && event.detail > 0) {
          ignoreClick = false;
          return true;
        }
        open(index);
        return true;
      }}
    >
      {entry.folder ? (
        <AlbumCover index={entry.index} width={edge} />
      ) : (
        <div className="gallery-cover" style={"height:" + edge + "px"}>
          <Thumbnail token={entry.index * 5} size={edge} />
        </div>
      )}
      <span>{(entry.folder ? "Album · " : "") + entry.name}</span>
    </ButtonBase>
  );
}

function GridRow({
  start,
  columns,
  tile
}: {
  start: number;
  columns: number;
  tile: number;
}) {
  const entries: Entry[] = [];
  const available = folder.value.entries;
  const end = Math.min(start + columns, available.length);
  for (let i = start; i < end; i++) {
    entries.push(available[i]);
  }
  return (
    <div className="gallery-row" key={start}>
      {entries.map((entry, col) => (
        <Card entry={entry} index={start + col} tile={tile} />
      ))}
    </div>
  );
}

function Grid() {
  const box = measures();
  const first = firstRow() * box.columns;
  const rows: number[] = [];
  const end = renderEnd();
  for (let i = first; i < end; i += box.columns) {
    rows.push(i);
  }
  const scroll = offset.value % box.row;
  return (
    <section
      className="gallery-grid"
      aria-label="Photos and albums"
      tabIndex={0}
      style={"height:" + box.height + "px"}
      onWheel={(event) =>
        scrollGrid(
          event.deltaY *
            (event.deltaMode === 1 ? 19 : event.deltaMode === 2 ? box.height : 1)
        )
      }
      onKeyDown={(event) => {
        if (event.key === "PageDown") {
          return scrollGrid(box.height);
        }
        if (event.key === "PageUp") {
          return scrollGrid(-box.height);
        }
        if (event.key === "ArrowDown") {
          return scrollGrid(40);
        }
        if (event.key === "ArrowUp") {
          return scrollGrid(-40);
        }
        return false;
      }}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div style={"margin-top:" + -scroll + "px"}>
        {rows.map((start) => (
          <GridRow start={start} columns={box.columns} tile={box.tile} />
        ))}
      </div>
    </section>
  );
}

function Browse() {
  if (folder.value.title === "" && folder.value.entries.length === 0) {
    return (
      <div className="gallery-empty">
        <Typography variant="h5" component="h2">
          Photos
        </Typography>
        <p>
          {available.value
            ? "Choose a folder to browse photos on this device"
            : "Local folders are available in the Android and desktop apps."}
        </p>
        {available.value ? (
          <Button variant="contained" disabled={pending.value !== ""} onClick={choose}>
            Choose folder
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="gallery-browse">
      <div className="gallery-toolbar">
        <ButtonBase
          type="button"
          disabled={!available.value || pending.value !== ""}
          onClick={choose}
        >
          Choose folder
        </ButtonBase>
        <ButtonBase
          type="button"
          disabled={
            !available.value || pending.value !== "" || folder.value.title === ""
          }
          onClick={() => navigate("refresh", -1)}
        >
          Refresh
        </ButtonBase>
        {folder.value.depth > 0 ? (
          <ButtonBase
            type="button"
            disabled={pending.value !== ""}
            onClick={() => navigate("up", -1)}
          >
            Up
          </ButtonBase>
        ) : null}
      </div>
      {folder.value.title !== "" ? <h2>{folder.value.title}</h2> : null}
      {folder.value.title !== "" && folder.value.entries.length === 0 ? (
        <p>No supported photos or albums in this folder.</p>
      ) : null}
      <Grid />
    </div>
  );
}

function ViewerImage({ state }: { state: Photo }) {
  if (state.handle === undefined) {
    if (state.state === "pending") {
      return null;
    }
    return (
      <div>
        <Snackbar
          id="gallery-image-error"
          open={() => true}
          message={() => issue(state.reason)}
          autoHideDuration={8000}
        />
        <ButtonBase type="button" onClick={() => open(selected.value)}>
          Retry image
        </ButtonBase>
      </div>
    );
  }
  const area = photoArea(state);
  const srcX = Math.floor(Math.min(area.maxX, panX.value) / area.scale);
  const srcY = Math.floor(Math.min(area.maxY, panY.value) / area.scale);
  const srcWidth = Math.min(
    area.sourceWidth - srcX,
    Math.max(1, Math.round(area.width / area.scale))
  );
  const srcHeight = Math.min(
    area.sourceHeight - srcY,
    Math.max(1, Math.round(area.height / area.scale))
  );
  return (
    <img
      src={state.handle}
      alt={folder.value.entries[selected.value].name}
      srcX={srcX}
      srcY={srcY}
      srcWidth={srcWidth}
      srcHeight={srcHeight}
      style={
        "width:" +
        area.width +
        "px;height:" +
        area.height +
        "px;margin-left:" +
        area.left +
        "px;margin-top:" +
        area.top +
        "px"
      }
    />
  );
}

function Viewer({ state }: { state: Photo }) {
  const previous = near(-1);
  const next = near(1);
  const width = viewerWidth(),
    height = viewerHeight();
  const ready = state.state === "ready";
  const area = photoArea(state);
  return (
    <section className="gallery-viewer" aria-label="Photo viewer">
      <div className="gallery-toolbar">
        <ButtonBase type="button" onClick={leave}>
          Albums
        </ButtonBase>
        <ButtonBase
          type="button"
          disabled={previous < 0}
          onClick={() => open(previous)}
        >
          Previous
        </ButtonBase>
        <ButtonBase type="button" disabled={next < 0} onClick={() => open(next)}>
          Next
        </ButtonBase>
      </div>
      <h2>{folder.value.entries[selected.value].name}</h2>
      <div
        className="gallery-canvas"
        style={"height:" + height + "px"}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={(event) => {
          if (event.ctrlKey) {
            scale(event.deltaY < 0 ? 1 : -1);
            return true;
          }
          if (zoom.value <= 1) {
            return false;
          }
          pan(
            event.shiftKey ? event.deltaY : event.deltaX,
            event.shiftKey ? 0 : event.deltaY
          );
          return true;
        }}
      >
        <ViewerImage state={state} />
      </div>
      <div className="gallery-toolbar gallery-pan">
        <ButtonBase
          type="button"
          disabled={!ready || panX.value <= 0}
          onClick={() => pan(-width / 4, 0)}
        >
          Pan left
        </ButtonBase>
        <ButtonBase
          type="button"
          disabled={!ready || panX.value >= area.maxX}
          onClick={() => pan(width / 4, 0)}
        >
          Pan right
        </ButtonBase>
        <ButtonBase
          type="button"
          disabled={!ready || panY.value <= 0}
          onClick={() => pan(0, -height / 4)}
        >
          Pan up
        </ButtonBase>
        <ButtonBase
          type="button"
          disabled={!ready || panY.value >= area.maxY}
          onClick={() => pan(0, height / 4)}
        >
          Pan down
        </ButtonBase>
      </div>
      <div className="gallery-toolbar">
        <ButtonBase
          type="button"
          disabled={!ready || zoom.value <= 1}
          onClick={() => scale(-1)}
        >
          Zoom out
        </ButtonBase>
        <ButtonBase type="button" onClick={() => scale(1 - zoom.value)}>
          Fit
        </ButtonBase>
        <ButtonBase
          type="button"
          disabled={!ready || zoom.value >= 4}
          onClick={() => scale(1)}
        >
          Zoom in
        </ButtonBase>
      </div>
    </section>
  );
}

export function hostedCommand(input: string): string {
  const parsed = parseJson(input);
  if (parsed.ok && isObject(parsed.value) && parsed.value.mode === modes.back) {
    if (selected.value >= 0) {
      leave();
      return '{"reply":"handled"}';
    }
    if (folder.value.depth > 0 && pending.value === "") {
      navigate("up", -1);
      return '{"reply":"handled"}';
    }
  }
  return '{"reply":"ignored"}';
}

export function hostedView() {
  const current = photo.value;
  return (
    <main
      className="gallery-root"
      onFrame={frame}
      onKeyDown={(event) => {
        if (selected.value < 0) {
          return false;
        }
        if (event.key === "Escape") {
          leave();
          return true;
        }
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          const target = near(event.key === "ArrowLeft" ? -1 : 1);
          if (target >= 0) {
            open(target);
          }
          return true;
        }
        return false;
      }}
    >
      {current === undefined ? <Browse /> : <Viewer state={current} />}
      <Snackbar
        id="gallery-status"
        open={() => status.value !== ""}
        message={() => status.value}
        autoHideDuration={6000}
        onClose={() => {
          status.value = "";
        }}
      />
    </main>
  );
}
