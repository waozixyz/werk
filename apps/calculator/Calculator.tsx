import { Snackbar } from "ziran/mui/snackbar";
import { memo, useSyncExternalStore } from "react";
import { Box, Button, Tab, Tabs, Typography } from "@mui/material";
import { evaluateExpression, formatNumber } from "./arithmetic";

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

// The keypad accepts ASCII and BMP math symbols. Preserve the 256-byte document limit.
function byteLength(text: string) {
  let size = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    size += code < 128 ? 1 : code < 2048 ? 2 : 3;
  }
  return size;
}

export function createCalculator(onSettings: () => void, focusDisplay: () => void) {
  let expression = "";
  let status = "";
  let scientific = false;
  let degrees = true;
  let second = false;
  let hyperbolic = false;
  let revision = 0;
  let listeners: (() => void)[] = [];
  function subscribe(listener: () => void) {
    listeners.push(listener);
    return () => {
      listeners = listeners.filter((entry) => entry !== listener);
    };
  }
  function changed() {
    revision += 1;
    for (let i = 0; i < listeners.length; i++) {
      listeners[i]();
    }
  }
  let previous = 0;
  let resultLength = 0;
  let showing = false;
  function changeMode(enabled: boolean): void {
    if (scientific !== enabled) {
      scientific = enabled;
      onSettings();
    }
    changed();
    focusDisplay();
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
      expression = "";
      resultLength = 0;
    }
    showing = false;
    status = "";
    const next = expression + text;
    if (byteLength(next) <= 256) {
      expression = next;
    }
  }

  function clear(): void {
    expression = "";
    status = "";
    resultLength = 0;
    showing = false;
  }

  function remove(): void {
    status = "";
    showing = false;
    expression = expression.slice(0, Math.max(0, expression.length - 1));
    resultLength = Math.min(resultLength, expression.length);
  }

  function evaluate(): void {
    const text = expression;
    if (text === "") {
      return;
    }
    const exponent = text.indexOf("e");
    const normalized =
      exponent >= 0 && exponent < resultLength
        ? text.slice(0, exponent) + "E" + text.slice(exponent + 1)
        : text;
    const answer = evaluateExpression(normalized, degrees, previous);
    if (!answer.valid) {
      status = answer.error;
      return;
    }
    previous = answer.value;
    expression = formatNumber(answer.value);
    resultLength = expression.length;
    showing = true;
    status = "";
  }

  function keyboard(event: {
    key: string;
    altKey?: boolean;
    ctrlKey?: boolean;
  }): boolean {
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
    changed();
    return true;
  }

  function padKey(
    index: number,
    advanced: boolean,
    second: boolean,
    hyperbolic: boolean
  ): PadKey {
    let label = advanced ? scientificPad[index] : basic[index];
    let text = advanced ? scientificText[index] : label === "−" ? "-" : label;
    const shifted = advanced && index >= 2 && index <= 9;
    if (advanced && index >= 2 && index <= 4) {
      if (hyperbolic) {
        label += "h";
      }
      if (second) {
        label += "⁻¹";
      }
      text = label + "(";
    }
    if (second && advanced && index >= 5 && index <= 9) {
      label = secondLabels[index - 5];
      text = secondText[index - 5];
    }
    const highlighted =
      label === "=" || (label === "2nd" && second) || (label === "hyp" && hyperbolic);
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
      second = !second;
    } else if (key.command === "hyp") {
      hyperbolic = !hyperbolic;
    } else {
      append(key.text);
    }
    if (key.shifted) {
      second = false;
      hyperbolic = false;
    }
    changed();
    focusDisplay();
  }

  return {
    subscribe,
    snapshot: () => revision,
    keyboard,
    press,
    changeMode,
    padKey,
    display: () => (expression === "" ? "0" : expression),
    status: () => status,
    scientific: () => scientific,
    second: () => second,
    hyperbolic: () => hyperbolic,
    degrees: () => degrees,
    toggleDegrees: () => {
      degrees = !degrees;
      onSettings();
      changed();
      focusDisplay();
    },
    restore: (text: string) => {
      scientific = text.charAt(0) === "1";
      degrees = text.charAt(2) === "1";
      changed();
    },
    settings: () => (scientific ? "1" : "0") + " " + (degrees ? "1" : "0"),
    dismiss: () => {
      status = "";
      changed();
    },
    saveFailed: () => {
      status = "Could not save calculator settings";
      changed();
    }
  };
}

type Model = ReturnType<typeof createCalculator>;

// Keep the keypad stable while expression and error text change.
const Keypad = memo(function Keypad({
  model,
  advanced,
  second,
  hyperbolic
}: {
  model: Model;
  advanced: boolean;
  second: boolean;
  hyperbolic: boolean;
}) {
  const columns = advanced ? 5 : 4;
  const rows: number[] = advanced ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 3, 4];
  const indices: number[] = advanced ? [0, 1, 2, 3, 4] : [0, 1, 2, 3];
  return (
    <Box className={advanced ? "calc-pad calc-advanced" : "calc-pad"}>
      {rows.map((row) => (
        <Box className="calc-row" key={row}>
          {indices.map((column) => {
            const index = row * columns + column;
            if (index >= scientificPad.length) {
              return null;
            }
            const value = model.padKey(index, advanced, second, hyperbolic);
            const wide = advanced && index === scientificPad.length - 1;
            const active = value.highlighted
              ? " calc-active"
              : value.label === "C"
                ? " calc-clear"
                : ["+", "−", "×", "÷", "⌫", "(", ")"].includes(value.label)
                  ? " calc-operation"
                  : "";
            const width = wide ? " calc-wide" : "";
            return (
              <Button
                key={index}
                size={advanced ? "small" : "medium"}
                type="button"
                className={`calc-key${active}${width}`}
                aria-label={value.label === "⌫" ? "Backspace" : value.label}
                onClick={() => model.press(value)}
              >
                {value.label}
              </Button>
            );
          })}
        </Box>
      ))}
    </Box>
  );
});

export function Calculator({ model }: { model: Model }) {
  useSyncExternalStore(model.subscribe, model.snapshot);
  const advanced = model.scientific();
  return (
    <Box className="calc-panel">
      <Tabs
        className="werk-tabs"
        value={advanced ? 1 : 0}
        onChange={(_, value) => model.changeMode(value === 1)}
      >
        <Tab value={0} label="Basic" />
        <Tab value={1} label="Scientific" />
      </Tabs>
      <Box
        className="calc-display"
        id="calculator-display"
        aria-label="Calculator display"
      >
        <Typography className="calc-expression">{model.display()}</Typography>
        <Box className="calc-display-row">
          {advanced ? (
            <Button
              type="button"
              className="calc-angle"
              aria-label="Switch angle units"
              onClick={model.toggleDegrees}
            >
              {model.degrees() ? "DEG" : "RAD"}
            </Button>
          ) : null}
        </Box>
      </Box>
      <Keypad
        model={model}
        advanced={advanced}
        second={model.second()}
        hyperbolic={model.hyperbolic()}
      />
      <Snackbar
        id="calculator-status"
        open={() => model.status() !== ""}
        message={model.status}
        onClose={model.dismiss}
      />
    </Box>
  );
}
