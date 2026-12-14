import { createRoot } from "react";
import { Tabs, Tab } from "@mui/material";
import "../modes.css";
import { bounds, focus, parseJson, signal } from "ziran";
import type { KeyEvent } from "ziran";
import { service } from "ziran";
import { modes } from "ziran/app/protocol";
import { isObject } from "ziran/json/json";
import { documentClient } from "ziran/storage/client";
import type { DocumentWrite } from "ziran/storage/client";
import { byteLength } from "ziran/text/utf8";
import { evaluateExpression, formatNumber } from "./arithmetic";
import "./calculator.css";

type PadKey = {
  label: string;
  text: string;
  command: string;
  highlighted: boolean;
  shifted: boolean;
};
const basic = [
  "C",
  "(",
  ")",
  "÷",
  "7",
  "8",
  "9",
  "×",
  "4",
  "5",
  "6",
  "−",
  "1",
  "2",
  "3",
  "+",
  "⌫",
  "0",
  ".",
  "="
];
const scientificPad = [
  "2nd",
  "hyp",
  "sin",
  "cos",
  "tan",
  "x²",
  "xʸ",
  "√x",
  "ln",
  "log",
  "(",
  ")",
  "1/x",
  "n!",
  "π",
  "C",
  "⌫",
  "%",
  "÷",
  "e",
  "7",
  "8",
  "9",
  "×",
  "EE",
  "4",
  "5",
  "6",
  "−",
  "Ans",
  "1",
  "2",
  "3",
  "+",
  "|x|",
  "±",
  "0",
  ".",
  "="
];
const scientificText = [
  "",
  "",
  "",
  "",
  "",
  "²",
  "^",
  "√(",
  "ln(",
  "log(",
  "(",
  ")",
  "⁻¹",
  "!",
  "π",
  "",
  "",
  "%",
  "÷",
  "e",
  "7",
  "8",
  "9",
  "×",
  "E",
  "4",
  "5",
  "6",
  "-",
  "Ans",
  "1",
  "2",
  "3",
  "+",
  "abs(",
  "−",
  "0",
  ".",
  ""
];
const secondLabels = ["x³", "ʸ√x", "∛x", "eˣ", "10ˣ"];
const secondText = ["³", "^(1÷", "∛(", "e^(", "10^("];

const documents = documentClient("", service("storage"));
const settingsName = "calculator.txt";
const expression = signal("");
const status = signal("");
const scientific = signal(false);
const degrees = signal(true);
const second = signal(false);
const hyperbolic = signal(false);
let previous = 0;
let resultLength = 0;
let showing = false;
let loaded = false;
let dirty = false;
let focused = false;
let pending: DocumentWrite | undefined;

function frame(): void {
  if (!focused && bounds("calculator-display") !== undefined) {
    focus("calculator-display");
    focused = true;
  }
  if (!loaded && documents.ready()) {
    const stored = documents.read(settingsName);
    if (stored.ok) {
      if (!dirty && !stored.missing && stored.text.length >= 3) {
        scientific.value = stored.text.charAt(0) === "1";
        degrees.value = stored.text.charAt(2) === "1";
      }
      loaded = true;
    }
  }
  if (pending !== undefined) {
    if (pending.done()) {
      pending = undefined;
    } else if (pending.failed() || pending.conflict()) {
      status.value = "Could not save calculator settings";
      pending = undefined;
    }
  }
  if (loaded && dirty && pending === undefined) {
    const settings = (scientific.value ? "1" : "0") + " " + (degrees.value ? "1" : "0");
    pending = documents.write(settingsName, settings);
    if (pending === undefined) {
      status.value = "Could not save calculator settings";
    }
    dirty = false;
  }
}

function changeMode(enabled: boolean): void {
  if (scientific.value !== enabled) {
    scientific.value = enabled;
    dirty = true;
  }
  focus("calculator-display");
}

function beginsValue(text: string): boolean {
  const first = text.charAt(0);
  const code = text.charCodeAt(0);
  return (
    (code >= 48 && code <= 57) ||
    (code >= 97 && code <= 122) ||
    first === "." ||
    first === "(" ||
    first === "A" ||
    first === "π" ||
    first === "√" ||
    first === "∛"
  );
}

function append(text: string): void {
  if (text === "") {
    return;
  }
  if (showing && beginsValue(text)) {
    expression.value = "";
    resultLength = 0;
  }
  showing = false;
  status.value = "";
  const next = expression.value + text;
  if (byteLength(next) <= 256) {
    expression.value = next;
  }
}

function clear(): void {
  expression.value = "";
  status.value = "";
  resultLength = 0;
  showing = false;
}

function remove(): void {
  status.value = "";
  showing = false;
  expression.value = expression.value.slice(
    0,
    Math.max(0, expression.value.length - 1)
  );
  resultLength = Math.min(resultLength, expression.value.length);
}

function evaluate(): void {
  const text = expression.value;
  if (text === "") {
    return;
  }
  const exponent = text.indexOf("e");
  const normalized =
    exponent >= 0 && exponent < resultLength
      ? text.slice(0, exponent) + "E" + text.slice(exponent + 1)
      : text;
  const answer = evaluateExpression(normalized, degrees.value, previous);
  if (!answer.valid) {
    status.value = answer.error;
    return;
  }
  previous = answer.value;
  expression.value = formatNumber(answer.value);
  resultLength = expression.value.length;
  showing = true;
  status.value = "";
}

function keyboard(event: KeyEvent): boolean {
  if (event.altKey || event.ctrlKey) {
    return false;
  }
  const key = event.key;
  if (key === "Escape") {
    clear();
  } else if (key === "Enter" || key === "=") {
    evaluate();
  } else if (key === "Backspace" || key === "Delete") {
    remove();
  } else if (key === "*") {
    append("×");
  } else if (key === "/") {
    append("÷");
  } else if (key === ",") {
    append(".");
  } else if (
    key.length === 1 &&
    (beginsValue(key) || "ABCDEFGHIJKLMNOPQRSTUVWXYZ)%+-−×÷^!²³".includes(key))
  ) {
    append(key);
  } else {
    return false;
  }
  return true;
}

function padKey(index: number, advanced: boolean): PadKey {
  let label = advanced ? scientificPad[index] : basic[index];
  let text = advanced ? scientificText[index] : label === "−" ? "-" : label;
  const shifted = advanced && index >= 2 && index <= 9;
  if (advanced && index >= 2 && index <= 4) {
    if (hyperbolic.value) {
      label += "h";
    }
    if (second.value) {
      label += "⁻¹";
    }
    text = label + "(";
  }
  if (second.value && advanced && index >= 5 && index <= 9) {
    label = secondLabels[index - 5];
    text = secondText[index - 5];
  }
  const highlighted =
    label === "=" ||
    (label === "2nd" && second.value) ||
    (label === "hyp" && hyperbolic.value);
  const command =
    label === "C" ||
    label === "⌫" ||
    label === "=" ||
    label === "2nd" ||
    label === "hyp"
      ? label
      : "";
  return { label, text, command, highlighted, shifted };
}

function press(key: PadKey): void {
  if (key.command === "C") {
    clear();
  } else if (key.command === "⌫") {
    remove();
  } else if (key.command === "=") {
    evaluate();
  } else if (key.command === "2nd") {
    second.value = !second.value;
  } else if (key.command === "hyp") {
    hyperbolic.value = !hyperbolic.value;
  } else {
    append(key.text);
  }
  if (key.shifted) {
    second.value = false;
    hyperbolic.value = false;
  }
  focus("calculator-display");
}

function Key({ value, index, wide }: { value: PadKey; index: number; wide: boolean }) {
  const active = value.highlighted
    ? " calc-active"
    : value.label === "C"
      ? " calc-clear"
      : ["+", "−", "×", "÷", "⌫", "(", ")"].includes(value.label)
        ? " calc-operation"
        : "";
  const width = wide ? " calc-wide" : "";
  return (
    <button
      key={index}
      type="button"
      className={`calc-key${active}${width}`}
      aria-label={value.label === "⌫" ? "Backspace" : value.label}
      onClick={() => press(value)}
    >
      {value.label}
    </button>
  );
}

function Pad() {
  const advanced = scientific.value;
  const columns = advanced ? 5 : 4;
  const rows: number[] = advanced ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 3, 4];
  const indices: number[] = advanced ? [0, 1, 2, 3, 4] : [0, 1, 2, 3];
  return (
    <div className={advanced ? "calc-pad calc-advanced" : "calc-pad"}>
      {rows.map((row) => (
        <div className="calc-row" key={row}>
          {indices.map((column) => {
            const index = row * columns + column;
            return index < scientificPad.length ? (
              <Key
                index={index}
                value={padKey(index, advanced)}
                wide={advanced && index === scientificPad.length - 1}
              />
            ) : null;
          })}
        </div>
      ))}
    </div>
  );
}

function Calculator() {
  return (
    <main className="calc-root" onFrame={frame} onKeyDown={keyboard}>
      <div className="calc-panel">
        <Tabs
          className="werk-tabs"
          value={scientific.value ? 1 : 0}
          onChange={(_, value) => changeMode(value === 1)}
        >
          <Tab value={0} label="Basic" />
          <Tab value={1} label="Scientific" />
        </Tabs>
        <div
          className="calc-display"
          id="calculator-display"
          tabIndex={0}
          aria-label="Calculator display"
        >
          <p className="calc-expression">
            {expression.value === "" ? "0" : expression.value}
          </p>
          <div className="calc-display-row">
            {scientific.value ? (
              <button
                type="button"
                title="Switch angle units"
                onClick={() => {
                  degrees.value = !degrees.value;
                  dirty = true;
                  focus("calculator-display");
                }}
              >
                {degrees.value ? "DEG" : "RAD"}
              </button>
            ) : null}
            <p role="status">{status.value}</p>
          </div>
        </div>
        <Pad />
      </div>
    </main>
  );
}

const renderView = createRoot(Calculator);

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
