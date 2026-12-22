import { bounds, print, signal, viewport } from "ziran";
import { createRoot } from "react";
import { Calculator, createCalculator } from "../apps/calculator/Calculator";
import "../apps/modes.css";
import "../apps/calculator/calculator.css";

const dark = signal(false);
const model = createCalculator(
  () => {},
  () => {}
);
const render = createRoot(() => <Calculator model={model} />);
let last = "";

/** One line per change: the window size, the theme and the places the test uses. */
function report(): boolean {
  const places = ["theme", "calculator-display"];
  let line = `view=${viewport().width}x${viewport().height} dark=${dark.value ? 1 : 0}`;
  for (const name of places) {
    const box = bounds(name);
    if (box) {
      line += ` ${name}=${box.x},${box.y},${box.width},${box.height}`;
    }
  }
  if (line !== last) {
    last = line;
    print(line);
  }
  return false;
}

export default (
  <window title="Calculator keys" w={400} h={760}>
    <main
      className={dark.value ? "mui mui-dark" : "mui mui-light"}
      style="background:var(--mui-background)"
      onFrame={report}
    >
      <button
        id="theme"
        style="height:40px"
        onClick={() => {
          dark.value = !dark.value;
        }}
      >
        Theme
      </button>
      <div className="calc-root" style="height:700px">
        {render()}
      </div>
    </main>
  </window>
);
