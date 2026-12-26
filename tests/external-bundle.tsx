import { createRoot } from "react";
import { parseJson } from "ziran";
import { modes, protocol } from "ziran/app/protocol";
import { isObject } from "ziran/json/json";

const identity = { id: "external-test", name: "External Workbook Test", icon: "" };
const view = createRoot(() => <main>{identity.name}</main>);

export function hostedView() {
  return view();
}

export function hostedCommand(raw: string): string | undefined {
  const request = parseJson(raw);
  if (!request.ok || !isObject(request.value)) return undefined;
  if (request.value.mode === modes.identify) return JSON.stringify({ code: protocol, identity });
  if (request.value.mode === modes.save) return JSON.stringify({ code: protocol, reply: "saved" });
  return undefined;
}
