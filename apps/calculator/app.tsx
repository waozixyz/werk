import { createRoot } from "react";
import "../modes.css";
import { bounds, focus, parseJson } from "ziran";
import { service } from "ziran";
import { modes } from "ziran/app/protocol";
import { isObject } from "ziran/json/json";
import { documentClient } from "ziran/storage/client";
import type { DocumentWrite } from "ziran/storage/client";
import { Calculator, createCalculator } from "./Calculator";
import "./calculator.css";

const documents = documentClient("", service("storage"));
const settingsName = "calculator.txt";
let loaded = false;
let dirty = false;
let focused = false;
let pending: DocumentWrite | undefined;

function frame(): void {
  if (!focused && bounds("calculator-host") !== undefined) {
    focus("calculator-host");
    focused = true;
  }
  if (!loaded && documents.ready()) {
    const stored = documents.read(settingsName);
    if (stored.ok) {
      if (!dirty && !stored.missing && stored.text.length >= 3) {
        model.restore(stored.text);
      }
      loaded = true;
    }
  }
  if (pending !== undefined) {
    if (pending.done()) {
      pending = undefined;
    } else if (pending.failed() || pending.conflict()) {
      model.saveFailed();
      pending = undefined;
    }
  }
  if (loaded && dirty && pending === undefined) {
    const settings = model.settings();
    pending = documents.write(settingsName, settings);
    if (pending === undefined) {
      model.saveFailed();
    }
    dirty = false;
  }
}

const model = createCalculator(
  () => {
    dirty = true;
  },
  () => focus("calculator-host")
);
const renderView = createRoot(() => (
  <main
    className="calc-root"
    id="calculator-host"
    tabIndex={0}
    onFrame={frame}
    onKeyDown={(event) => event.key !== "Escape" && model.keyboard(event)}
  >
    <Calculator model={model} />
  </main>
));

export function hostedView() {
  return renderView();
}

export function hostedCommand(raw: string): string | undefined {
  const message = parseJson(raw);
  if (!message.ok || !isObject(message.value) || message.value.mode !== modes.save) {
    return undefined;
  }
  frame();
  return JSON.stringify({ reply: dirty || pending !== undefined ? "failed" : "saved" });
}
