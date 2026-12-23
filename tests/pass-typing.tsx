import { exit, writeError } from "ziran/process/process";
import { print } from "ziran";
import { openEmbedded } from "ziran/embedded-app/embedded";
import pass from "../build/pass.zx.bin";

const typed: Record<string, string> = {
  "pass-site": "example.com",
  "pass-login": "alice",
  "pass-master": "test master"
};

/** An empty store: no settings and no saved profiles. */
function broker(name: string, request: string): string | undefined {
  const op = (JSON.parse(request) as { op: string }).op;
  return name === "storage" && op === "read"
    ? '{"ok":true,"missing":true,"text":""}'
    : undefined;
}

interface Node {
  props?: Record<string, unknown>;
  children?: unknown[];
}

function settle(value: unknown): unknown {
  return typeof value === "function" ? settle((value as () => unknown)()) : value;
}

/** The text fields of a view, by the end of their id. */
function fields(value: unknown, found: Record<string, Node>) {
  const node = settle(value);
  if (Array.isArray(node)) {
    node.forEach((child) => fields(child, found));
  } else if (typeof node === "object" && node !== null) {
    const { props = {}, children = [] } = node as Node;
    const id = String(settle(props.id));
    for (const name of Object.keys(typed)) {
      if (id.endsWith(name) && typeof props.onInput === "function") {
        found[name] = node as Node;
      }
    }
    fields(children, found);
  }
}

const app = openEmbedded(pass, broker);
function view() {
  const found: Record<string, Node> = {};
  fields(app?.view({ x: 0, y: 0, width: 860, height: 720 }), found);
  return found;
}

for (const [name, text] of Object.entries(typed)) {
  const field = view()[name];
  if (field === undefined) {
    writeError(`${name} is not shown\n`);
    exit(1);
  }
  (field?.props?.onInput as (text: string) => void)(text);
  const kept = settle(view()[name]?.props?.value);
  if (kept !== text) {
    writeError(`${name} holds ${JSON.stringify(kept)}, not ${JSON.stringify(text)}\n`);
    exit(1);
  }
}
print("PASS Pass keeps typed text");
