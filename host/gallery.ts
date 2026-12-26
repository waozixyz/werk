import { parseJson } from "ziran";
import type { ImageHandle } from "ziran";
import { service } from "ziran";
import type { DocumentStorage, DocumentWrite } from "ziran/storage/client";
import { isObject } from "ziran/json/json";

const folders = service("image-folders");
const locationFile = "location.txt";
const fullImage = 2600;

interface Photo {
  image: number;
  handle?: ImageHandle;
}

interface GalleryService {
  call: (request: string) => string;
  close: () => void;
}

function folder(request: Record<string, unknown>): Record<string, unknown> {
  const wire = folders(JSON.stringify(request));
  if (wire !== undefined) {
    const value = parseJson(wire);
    if (value.ok && isObject(value.value)) {
      return value.value;
    }
  }
  return { state: "error", reason: "unavailable" };
}

function index(value: unknown, limit: number): number {
  return typeof value === "number" &&
    value >= 0 &&
    value < limit &&
    Math.floor(value) === value
    ? value
    : -1;
}

function response(state: string, reason = ""): string {
  return JSON.stringify({ state, reason });
}

export function galleryService(
  data: DocumentStorage,
  grant: (token: number, image: ImageHandle | undefined) => boolean,
  onWrite?: (name: string, write: DocumentWrite | undefined) => void
): GalleryService {
  let photos: (Photo | undefined)[] = [];
  let initialized = false;
  let choosing = false;
  let pending: DocumentWrite | undefined;
  let candidate = "";

  function release(token: number): void {
    const photo = photos[token];
    if (photo !== undefined) {
      folder({ op: "release", image: photo.image });
      grant(token, undefined);
      photos[token] = undefined;
    }
  }

  function clear(): void {
    for (let token = 0; token < photos.length; token++) {
      release(token);
    }
    photos = [];
  }

  function choose(): string {
    if (choosing || pending !== undefined) {
      return response("error", "busy");
    }
    const selected = folder({ op: "choose" });
    choosing = selected.state === "pending";
    return JSON.stringify(selected);
  }

  function choice(): string {
    if (pending !== undefined) {
      if (pending.done()) {
        pending = undefined;
        clear();
        const restored = folder({ op: "restore", location: candidate });
        candidate = "";
        return restored.state === "pending"
          ? response("listing")
          : JSON.stringify(restored);
      }
      if (pending.failed() || pending.conflict()) {
        pending = undefined;
        candidate = "";
        return response("error", "save");
      }
      return response("pending");
    }
    if (!choosing) {
      return response("empty");
    }
    const selected = folder({ op: "choice" });
    if (selected.state === "pending") {
      return response("pending");
    }
    choosing = false;
    const location = selected.location;
    if (selected.state !== "ready" || typeof location !== "string") {
      return response(String(selected.state), String(selected.reason ?? ""));
    }
    const before = data.read(locationFile);
    if (!before.ok) {
      return response("error", "save");
    }
    candidate = location;
    pending = data.writeIf(
      locationFile,
      location,
      before.missing ? { missing: true } : { text: before.text }
    );
    onWrite?.(locationFile, pending);
    if (pending === undefined) {
      candidate = "";
      return response("error", "save");
    }
    return choice();
  }

  function image(item: Record<string, unknown>): string {
    const entry = index(item.index, 512);
    const cover = index(item.cover, 4);
    const preview = item.preview === true;
    if (entry < 0 || (item.cover !== undefined && cover < 0)) {
      return response("error", "request");
    }
    const token = preview ? entry * 5 + cover + 1 : fullImage;
    release(token);
    const started = folder({
      op: "image",
      index: entry,
      cover: cover < 0 ? undefined : cover,
      preview
    });
    if (started.state === "pending" && typeof started.image === "number") {
      while (photos.length < token) {
        photos.push(undefined);
      }
      photos[token] = { image: started.image };
      return JSON.stringify({ state: "pending", token });
    }
    return response(String(started.state), String(started.reason ?? ""));
  }

  function poll(token: number): string {
    const photo = photos[token];
    if (photo === undefined) {
      return response("empty");
    }
    const result = folder({ op: "poll", image: photo.image });
    if (result.state === "ready" && typeof result.mime === "string") {
      if (photo.handle === undefined) {
        const handle = { __ziranImage: photo.image, mime: result.mime };
        if (!grant(token, handle)) {
          release(token);
          return response("error", "format");
        }
        photo.handle = handle;
      }
      return JSON.stringify({
        state: "ready",
        token,
        mime: result.mime,
        width: result.width,
        height: result.height
      });
    }
    if (result.state !== "pending") {
      release(token);
    }
    return response(String(result.state), String(result.reason ?? ""));
  }

  function call(request: string): string {
    const parsed = request.length < 2048 ? parseJson(request) : undefined;
    if (parsed === undefined || !parsed.ok || !isObject(parsed.value)) {
      return response("error", "request");
    }
    const value = parsed.value;
    const op = value.op;
    if (!initialized) {
      if (op !== "list" || !data.ready()) {
        return data.failed() ? response("error", "save") : response("pending");
      }
      initialized = true;
      const saved = data.read(locationFile);
      if (!saved.ok) {
        return response("error", "read");
      }
      if (!saved.missing && saved.text !== "") {
        return JSON.stringify(folder({ op: "restore", location: saved.text }));
      }
    }

    if (op === "choose") {
      return choose();
    }
    if (op === "choice") {
      return choice();
    }
    if (op === "list") {
      return JSON.stringify(folder({ op: "list" }));
    }
    if (op === "enter" || op === "refresh" || op === "up") {
      clear();
      return JSON.stringify(folder({ op, index: index(value.index, 512) }));
    }
    if (op === "image") {
      return image(value);
    }
    if (op === "poll" || op === "release") {
      const token = index(value.token, fullImage + 1);
      if (token < 0) {
        return response("error", "request");
      }
      if (op === "poll") {
        return poll(token);
      }
      release(token);
      return response("empty");
    }
    return response("error", "request");
  }

  function close(): void {
    clear();
    folder({ op: "close" });
  }

  return { call, close };
}

export function galleryPreview(data: DocumentStorage) {
  interface Preview {
    token: number;
    image?: ImageHandle;
  }

  let previewService: GalleryService | undefined;
  let listed = false;
  let pending: Preview[] = [];
  let images: ImageHandle[] = [];

  function request(
    source: GalleryService,
    fields: Record<string, unknown>
  ): Record<string, unknown> {
    const result = parseJson(source.call(JSON.stringify(fields)));
    return result.ok && isObject(result.value) ? result.value : { state: "error" };
  }

  function grant(token: number, image: ImageHandle | undefined): boolean {
    for (let index = 0; index < pending.length; index++) {
      if (pending[index].token === token) {
        pending[index].image = image;
        return true;
      }
    }
    return false;
  }

  function frame(): boolean {
    const current =
      previewService === undefined ? galleryService(data, grant) : previewService;
    previewService = current;
    if (!listed) {
      const listing = request(current, { op: "list" });
      if (listing.state === "pending" || listing.state === "listing") {
        return false;
      }
      listed = true;
      if (listing.state !== "ready" || !Array.isArray(listing.entries)) {
        return false;
      }
      const entries: unknown[] = listing.entries;
      for (let index = 0; index < entries.length && pending.length < 2; index++) {
        const entry = entries[index];
        if (isObject(entry) && entry.folder === false) {
          const preview = request(current, {
            op: "image",
            index,
            preview: true
          });
          if (preview.state === "pending" && typeof preview.token === "number") {
            pending.push({ token: preview.token });
          }
        }
      }
    }
    let changed = false;
    const waiting: Preview[] = [];
    for (let index = 0; index < pending.length; index++) {
      const preview = pending[index];
      const reply = request(current, { op: "poll", token: preview.token });
      if (reply.state === "pending") {
        waiting.push(preview);
      } else if (preview.image !== undefined) {
        images.push(preview.image);
        changed = true;
      }
    }
    pending = waiting;
    return changed;
  }

  function close(): void {
    if (previewService !== undefined) {
      previewService.close();
      previewService = undefined;
    }
    listed = false;
    pending = [];
    images = [];
  }

  return { frame, close, images: () => images };
}
