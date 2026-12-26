import { parseJson } from "ziran";
import { isObject } from "ziran/json/json";
import type {
  DocumentStorage,
  DocumentVersion,
  DocumentWrite
} from "ziran/storage/documents";

export const dashboardFile = "home.json";
export const hidden = 0;
export const pinned = 1;
export const widget = 2;

const defaultOrder = [
  "clock",
  "calendar",
  "pass",
  "gallery",
  "auth",
  "calculator",
  "workbook",
  "taskmgr"
];

export interface DashboardEntry {
  id: string;
  mode: number;
}

export interface DashboardState {
  entries: () => DashboardEntry[];
  editing: () => boolean;
  changed: () => boolean;
  begin: () => void;
  cancel: () => void;
  setMode: (id: string, mode: number) => boolean;
  move: (id: string, delta: number) => boolean;
  save: () => boolean;
  poll: () => boolean;
  flushed: () => boolean;
  status: () => string;
  dismiss: () => void;
}

function knownMode(mode: unknown): mode is number {
  return mode === hidden || mode === pinned || mode === widget;
}

function position(entries: DashboardEntry[], id: string): number {
  for (let i = 0; i < entries.length; i++) {
    if (entries[i].id === id) {
      return i;
    }
  }
  return -1;
}

function contains(ids: string[], id: string): boolean {
  for (let index = 0; index < ids.length; index++) {
    if (ids[index] === id) {
      return true;
    }
  }
  return false;
}

function addMissing(entries: DashboardEntry[], ids: string[]) {
  for (let index = 0; index < ids.length; index++) {
    const id = ids[index];
    if (id !== "entity" && position(entries, id) < 0) {
      entries.push({ id, mode: widget });
    }
  }
}

export function decodeLayout(text: string, installed: string[]): DashboardEntry[] {
  const layout: DashboardEntry[] = [];
  if (text !== "") {
    const parsed = parseJson(text);
    const value = parsed.value;
    if (
      parsed.ok &&
      isObject(value) &&
      (value.v === undefined || value.v === 1) &&
      Array.isArray(value.order)
    ) {
      const order = value.order as unknown[];
      for (let index = 0; index < order.length; index++) {
        const entry = order[index];
        if (
          isObject(entry) &&
          typeof entry.id === "string" &&
          entry.id !== "entity" &&
          contains(installed, entry.id) &&
          position(layout, entry.id) < 0 &&
          knownMode(entry.mode)
        ) {
          layout.push({ id: entry.id, mode: entry.mode });
        }
      }
    }
  }
  if (!layout.length) {
    for (let index = 0; index < defaultOrder.length; index++) {
      const id = defaultOrder[index];
      if (contains(installed, id)) {
        layout.push({ id, mode: widget });
      }
    }
  }
  addMissing(layout, installed);
  return layout;
}

export function encodeLayout(entries: DashboardEntry[]): string {
  return JSON.stringify({ v: 1, order: entries }) + "\n";
}

function copy(entries: DashboardEntry[]): DashboardEntry[] {
  return entries.map((entry) => ({ id: entry.id, mode: entry.mode }));
}

// The caller supplies the host's private profile document scope. Save compares
// with the last durable image so two open windows cannot overwrite each other.
export function dashboard(
  storage: DocumentStorage,
  installed: string[]
): DashboardState {
  let saved = decodeLayout("", installed);
  let draft: DashboardEntry[] | undefined;
  let observed: DocumentVersion | undefined;
  let pending: DocumentWrite | undefined;
  let message = "";
  let unsaved = false;

  function load(): boolean {
    const result = storage.read(dashboardFile);
    if (!result.ok) {
      return false;
    }
    observed = result.missing ? { missing: true } : { text: result.text };
    saved = decodeLayout(result.text, installed);
    return true;
  }

  function poll(): boolean {
    const write = pending;
    if (write !== undefined) {
      if (write.done() && draft !== undefined) {
        observed = { text: encodeLayout(draft) };
        saved = draft;
        draft = undefined;
        pending = undefined;
        unsaved = false;
        message = "saved";
        return true;
      }
      if (write.conflict()) {
        pending = undefined;
        load();
        message = "layout changed in another window, edits kept";
        return true;
      }
      if (write.failed()) {
        pending = undefined;
        message = "save failed, edits kept";
        return true;
      }
      return false;
    }
    return observed === undefined && storage.ready() && load();
  }

  function begin() {
    if (draft === undefined) {
      poll();
      if (observed === undefined) {
        message = "saved layout is unavailable";
        return;
      }
      draft = copy(saved);
      message = "";
    }
  }

  function cancel() {
    if (pending === undefined) {
      draft = undefined;
      unsaved = false;
      message = "";
    }
  }

  function setMode(id: string, mode: number): boolean {
    const current = draft;
    if (current === undefined || pending !== undefined || !knownMode(mode)) {
      return false;
    }
    const index = position(current, id);
    if (index < 0) {
      return false;
    }
    current[index].mode = mode;
    return true;
  }

  function move(id: string, delta: number): boolean {
    const current = draft;
    if (current === undefined || pending !== undefined || delta !== Math.floor(delta)) {
      return false;
    }
    const from = position(current, id);
    const target = from + delta;
    if (from < 0 || target < 0 || target >= current.length) {
      return false;
    }
    const entry = current[from];
    const direction = delta < 0 ? -1 : 1;
    for (let i = from; i !== target; i += direction) {
      current[i] = current[i + direction];
    }
    current[target] = entry;
    return true;
  }

  function status(): string {
    return message;
  }

  function save(): boolean {
    const current = draft;
    if (current === undefined || pending !== undefined) {
      return false;
    }
    unsaved = true;
    const baseline = observed;
    if (baseline === undefined) {
      message = "saved layout is unavailable, edits kept";
      return false;
    }
    pending = storage.writeIf(dashboardFile, encodeLayout(current), baseline);
    if (pending === undefined) {
      message = "save failed, edits kept";
      return false;
    }
    message = "saving";
    poll();
    const result = status();
    return result === "saving" || result === "saved";
  }

  return {
    entries: () => copy(draft ?? saved),
    editing: () => draft !== undefined,
    changed: () => draft !== undefined && encodeLayout(draft) !== encodeLayout(saved),
    begin,
    cancel,
    setMode,
    move,
    save,
    poll,
    flushed: () => !unsaved,
    status,
    dismiss: () => {
      message = "";
    }
  };
}
