import { exit, writeError } from "ziran/process/process";
import { print } from "ziran";
import { openEmbedded } from "ziran/embedded-app/embedded";
import gallery from "../build/gallery.zx.bin";

const unsupported = "Local folders are available in the Android and desktop apps.";
const listing =
  '{"state":"ready","title":"Trip","depth":0,"limited":false,"entries":[]}';
const invite = "Choose a folder to browse photos on this device";
let list: string | undefined = '{"state":"empty"}';
let choice: string | undefined = '{"state":"pending"}';

/** Answer as the Werkzeug host does; undefined is a provider that failed. */
function broker(_name: string, request: string): string | undefined {
  const op = (JSON.parse(request) as { op: string }).op;
  if (op === "choose") {
    return '{"state":"pending"}';
  }
  return op === "choice" ? choice : list;
}

interface Node {
  tag?: string;
  props?: Record<string, unknown>;
  children?: unknown[];
}

function call(value: unknown): unknown {
  return (value as () => unknown)();
}

function settle(value: unknown): unknown {
  return typeof value === "function" ? settle(call(value)) : value;
}

/** The visible text of a view, one line per text, and its buttons by label. */
function read(value: unknown, lines: string[], buttons: Record<string, () => void>) {
  const node = settle(value);
  if (typeof node === "string") {
    lines.push(node);
  } else if (Array.isArray(node)) {
    for (const child of node) {
      read(child, lines, buttons);
    }
  } else if (typeof node === "object" && node !== null) {
    const { props = {}, children = [] } = node as Node;
    if (props.when !== undefined && !settle(props.when)) {
      return;
    }
    const start = lines.length;
    read(children, lines, buttons);
    if (typeof props.onClick === "function" && !settle(props.disabled)) {
      buttons[lines.slice(start).join(" ")] = props.onClick as () => void;
    }
  }
}

/** Run Gallery's own frame, which polls the host. */
function runFrame(value: unknown, time: number): void {
  const node = settle(value) as Node | undefined;
  if (node?.tag === "main") {
    (node.props?.onFrame as (time: number) => unknown)(time);
  } else {
    for (const child of node?.children ?? []) {
      runFrame(child, time);
    }
  }
}

function open() {
  const app = openEmbedded(gallery, broker);
  if (app === undefined) {
    throw new Error("cannot open build/gallery.zx.bin; run make guests first");
  }
  const area = { x: 0, y: 0, width: 400, height: 600 };
  let buttons: Record<string, () => void> = {};
  const show = () => {
    let lines: string[] = [];
    for (let i = 0; i < 3; i++) {
      runFrame(app.view(area), i * 16);
      lines = [];
      buttons = {};
      read(app.view(area), lines, buttons);
    }
    return lines.join("\n");
  };
  return {
    show,
    choose: () => {
      choice = '{"state":"pending"}';
      show();
      buttons["Choose folder"]();
      show();
    },
    close: app.close
  };
}

function expect(shown: string, wanted: string[], unwanted: string[], message: string) {
  for (const text of wanted) {
    if (!shown.includes(text)) {
      throw new Error(`${message}: missing "${text}" in\n${shown}`);
    }
  }
  for (const text of unwanted) {
    if (shown.includes(text)) {
      throw new Error(`${message}: unexpected "${text}" in\n${shown}`);
    }
  }
  print("PASS " + message);
}

function test() {
  let app = open();
  expect(app.show(), [invite], [unsupported], "an empty Gallery offers a folder");
  app.choose();
  choice = '{"state":"cancelled"}';
  expect(
    app.show(),
    [invite, "Choose folder"],
    [unsupported, "system window", "cancelled"],
    "closing the folder window returns to the start"
  );
  app.choose();
  choice = listing;
  expect(app.show(), ["Trip"], [unsupported], "a folder can be chosen afterwards");
  app.choose();
  choice = '{"state":"cancelled"}';
  expect(app.show(), ["Trip"], [unsupported], "closing it keeps the open folder");
  app.choose();
  choice = undefined;
  expect(
    app.show(),
    ["Trip", "Could not choose a folder."],
    [unsupported],
    "a failed provider is an error, not a missing feature"
  );
  app.choose();
  choice = listing;
  expect(app.show(), ["Trip"], ["Could not"], "choosing works after a failure");
  app.close();
  list = '{"state":"unavailable"}';
  app = open();
  expect(
    app.show(),
    [unsupported],
    ["Choose folder"],
    "a host without folders says so"
  );
  app.close();
  list = undefined;
  app = open();
  expect(
    app.show(),
    [invite, "Choose folder", "Could not open your photos."],
    [unsupported],
    "a provider that fails at once is an error too"
  );
  app.close();
}

let done = false;
export default (
  <window title="Gallery picker" w={400} h={600}>
    <main
      style="height:100px"
      onFrame={() => {
        if (!done) {
          done = true;
          try {
            test();
            exit(0);
          } catch (error) {
            writeError(String(error) + "\n");
            exit(1);
          }
        }
        return false;
      }}
    />
  </window>
);
