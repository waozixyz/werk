// Isolated comparison entry. Both Android benchmarks start with a new session.
import { createRoot } from "react";
import { Calculator, createCalculator } from "../../apps/calculator/Calculator";
import "../../apps/modes.css";
import "../../apps/calculator/calculator.css";

const model = createCalculator(
  () => {},
  () => {}
);
const render = createRoot(() => <Calculator model={model} />);
export default (
  <window title="Calculator" w={400} h={700}>
    <main className="mui mui-light calc-root" onKeyDown={model.keyboard}>
      {render()}
    </main>
  </window>
);
