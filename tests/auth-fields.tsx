import { bounds, print, signal, viewport } from "ziran";
import { exit, writeError } from "ziran/process/process";
import { openEmbedded } from "ziran/embedded-app/embedded";
import auth from "../build/auth.zx.bin";
import "ziran/mui/palette.css";
import "ziran/mui/foundation.css";
import "ziran/mui/typography.css";
import "ziran/mui/controls.css";

// The window is as narrow as a small phone. No account is stored.
const fields = {
  "auth-links": "Paste links or an export",
  "auth-service": "Service, such as GitHub",
  "auth-name": "Account name or email",
  "auth-secret": ""
};
/** An empty store: no accounts, no usage and no earlier file. */
function broker(name: string, request: string): string | undefined {
  const op = (JSON.parse(request) as { op: string }).op;
  if (name === "storage") {
    return op === "read"
      ? '{"ok":true,"missing":true,"text":""}'
      : '{"ok":true,"ready":true}';
  }
  return op === "list" ? '{"state":"done","version":1,"items":[]}' : undefined;
}

const app = openEmbedded(auth, broker);
const frames = signal(0);

interface Node {
  props?: Record<string, unknown>;
  children?: unknown[];
}

function call(value: unknown): unknown {
  return (value as () => unknown)();
}

function settle(value: unknown): unknown {
  return typeof value === "function" ? settle(call(value)) : value;
}

/** Return a view's text, pressing the button that carries the label. */
function press(value: unknown, label: string): string {
  const node = settle(value);
  if (typeof node === "string") {
    return node;
  }
  if (Array.isArray(node)) {
    return node.map((child) => press(child, label)).join("");
  }
  if (typeof node !== "object" || node === null) {
    return "";
  }
  const { props = {}, children = [] } = node as Node;
  const text = press(children, label);
  if (text === label && typeof props.onClick === "function") {
    (props.onClick as () => void)();
  }
  return text;
}

function view() {
  return app?.view({ x: 0, y: 0, width: viewport().width, height: viewport().height });
}

function verify(): boolean {
  frames.value++;
  if (frames.value === 3) {
    press(view(), "Add account");
  }
  if (frames.value === 12) {
    const form = Math.min(520, viewport().width) - 28;
    for (const [id, hint] of Object.entries(fields)) {
      const field = bounds("ziran-embedded-1-" + id);
      const text = bounds("hint-" + id);
      if (field === undefined || Math.abs(field.width - form) > 1) {
        writeError(`${id}: ${JSON.stringify(field)} is not ${form} wide\n`);
        exit(1);
      } else if (hint !== "" && (text === undefined || text.width > field.width - 26)) {
        writeError(`${id}: its hint needs ${text?.width} of ${field.width - 26}\n`);
        exit(1);
      }
    }
    print(`PASS Auth fields fit their hints at ${viewport().width}`);
    exit(0);
  }
  return true;
}

export default (
  <window title="Auth fields" w={320} h={700}>
    <main className="mui mui-light" onFrame={verify}>
      <div style="height:560px">{frames.value >= 0 ? view() : undefined}</div>
      {Object.entries(fields).map(([id, hint]) => (
        <div>
          <span id={"hint-" + id} style="display:inline-block;font-size:16px">
            {hint}
          </span>
        </div>
      ))}
    </main>
  </window>
);
