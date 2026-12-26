// Driven by Ziran's shared-module-memory/editor_grants.py on disposable profiles.
import { parseJson, print } from "ziran";
import { modes } from "ziran/app/protocol";
import type { EmbeddedApp } from "ziran/embedded-app/embedded";
import { openEmbedded } from "ziran/embedded-app/embedded";
import { access, env, sleep, writeNewText } from "ziran/process/process";
import workbook from "../build/workbook.zx.bin";
import { nativeWorkbook } from "../host/native-workbook";

function check(ok: boolean, label: string): void {
  if (!ok) throw new Error(label);
}

const root = env("WERK_DATA");
const outside = env("WORKBOOK_TEST_OUTSIDE");
if (!root || !outside || !access(root + "/grant-test") || !access(outside)) {
  throw new Error("Expected the private grant test fixtures");
}
let guest: EmbeddedApp | undefined;
const session = nativeWorkbook(
  (token, image) => guest !== undefined && guest.grantImage(token, image)
);
const service = "workbook-document";
guest = openEmbedded(workbook, session.broker);
if (!guest) throw new Error("Workbook guest failed to open");

function request(op: string, id: number, args: unknown[]) {
  const raw = session.broker(service, JSON.stringify({ op, id, args }));
  if (!raw) throw new Error("missing document reply");
  const parsed = parseJson(raw);
  if (!parsed.ok) throw new Error("invalid document reply");
  return parsed.value as { ok: boolean; value?: unknown };
}

function verify(path: string) {
  const doc = request("document", 0, []).value as { id: number; name: string };
  check(doc.id > 0 && doc.name === "workbook.gnumeric", "private document");
  check(request("cellText", doc.id, [0, 0, 0]).value === "29", "private marker");
  check(request("open", doc.id, [path]).ok === false, "guest path open");
  check(request("save", doc.id, [path]).ok === false, "guest path save");
  check(request("cellText", doc.id + 1, [0, 0, 0]).ok === false, "foreign id");
  check(request("save", doc.id, []).value === true, "private save");
}

const reload = JSON.stringify({ mode: modes.command, command: "documentChanged" });
check(guest.command(reload) === '{"reply":"opened"}', "guest document");
verify(outside);
check(writeNewText(root + "/ready", "ready"), "signal ready");
for (let i = 0; i < 600 && !access(root + "/closed"); i++) sleep(50);
check(access(root + "/closed") && access(outside), "standalone closed");
check(guest.command(reload) === '{"reply":"opened"}', "guest reopen");
verify(outside);
guest.close();
session.close();
print("Workbook guest and broker grant checks passed");
