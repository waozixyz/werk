export type Answer = { valid: boolean; value: number; error: string };

const pi = 3.141592653589793;
const e = 2.718281828459045;
const functions = [
  "sinh⁻¹",
  "cosh⁻¹",
  "tanh⁻¹",
  "asinh",
  "acosh",
  "atanh",
  "sin⁻¹",
  "cos⁻¹",
  "tan⁻¹",
  "asin",
  "acos",
  "atan",
  "sinh",
  "cosh",
  "tanh",
  "sin",
  "cos",
  "tan",
  "ln",
  "log",
  "abs",
  "exp"
];

function digit(text: string): boolean {
  const code = text.charCodeAt(0);
  return code >= 48 && code <= 57;
}

export function evaluateExpression(
  source: string,
  degrees: boolean,
  previous: number
): Answer {
  let position = 0;
  let error = "";

  function evaluate(): Answer {
    const value = sum();
    skipSpaces();
    if (error === "" && position < source.length) {
      error = "Cannot read this expression";
    }
    if (error === "" && value !== value) {
      error = "Not a real number";
    }
    if (error === "" && Math.abs(value) >= 1e300) {
      error = "Result is too large";
    }
    return {
      valid: error === "",
      value: error === "" ? value + 0 : 0,
      error: error
    };
  }

  function fail(message: string): number {
    if (error === "") {
      error = message;
    }
    return 0;
  }

  function skipSpaces(): void {
    while (position < source.length && source.charAt(position) === " ") {
      position += 1;
    }
  }

  function peek(symbol: string): boolean {
    skipSpaces();
    return source.slice(position, position + symbol.length) === symbol;
  }

  function take(symbol: string): boolean {
    if (!peek(symbol)) {
      return false;
    }
    position += symbol.length;
    return true;
  }

  function sum(): number {
    let value = product();
    while (error === "") {
      if (take("+")) {
        value += product();
      } else if (take("-") || take("−")) {
        value -= product();
      } else {
        break;
      }
    }
    return value;
  }

  function product(): number {
    let value = signed();
    while (error === "") {
      if (take("×") || take("*")) {
        value *= signed();
      } else if (take("÷") || take("/")) {
        const divisor = signed();
        if (divisor === 0) {
          return fail("Cannot divide by zero");
        }
        value /= divisor;
      } else if (startsFactor()) {
        value *= power();
      } else {
        break;
      }
    }
    return value;
  }

  function startsFactor(): boolean {
    skipSpaces();
    if (position >= source.length) {
      return false;
    }
    const text = source.charAt(position);
    const code = text.charCodeAt(0);
    return (
      digit(text) ||
      (code >= 97 && code <= 122) ||
      text === "A" ||
      text === "." ||
      text === "(" ||
      text === "π" ||
      text === "√" ||
      text === "∛"
    );
  }

  function signed(): number {
    if (take("-") || take("−")) {
      return -signed();
    }
    if (take("+")) {
      return signed();
    }
    return power();
  }

  function power(): number {
    const base = postfix();
    if (error !== "" || !take("^")) {
      return base;
    }
    const exponent = signed();
    if (base === 0 && exponent < 0) {
      return fail("Cannot divide by zero");
    }
    if (base < 0 && (Math.trunc(exponent) !== exponent || Math.abs(exponent) >= 1e15)) {
      return fail("Not a real number");
    }
    return Math.pow(base, exponent);
  }

  function postfix(): number {
    let value = atom();
    while (error === "") {
      if (take("%")) {
        value /= 100;
      } else if (take("²")) {
        value *= value;
      } else if (take("³")) {
        value = value * value * value;
      } else if (take("⁻¹")) {
        if (value === 0) {
          return fail("Cannot divide by zero");
        }
        value = 1 / value;
      } else if (take("!")) {
        value = factorial(value);
      } else {
        break;
      }
    }
    return value;
  }

  function atom(): number {
    if (error !== "") {
      return 0;
    }
    if (take("(")) {
      return bracketed();
    }
    if (take("π") || take("pi")) {
      return pi;
    }
    if (take("Ans")) {
      return previous;
    }
    if (take("√") || take("sqrt")) {
      const value = argument();
      return value < 0 ? fail("Not a real number") : Math.sqrt(value);
    }
    if (take("∛") || take("cbrt")) {
      return Math.cbrt(argument());
    }
    for (let index = 0; index < functions.length; index += 1) {
      const name = functions[index];
      if (take(name)) {
        return apply(name, argument());
      }
    }
    if (take("e")) {
      return e;
    }
    return parseNumber();
  }

  function bracketed(): number {
    const value = sum();
    if (!take(")") && position < source.length) {
      fail("Missing closing bracket");
    }
    return value;
  }

  function argument(): number {
    return take("(") ? bracketed() : signed();
  }

  function apply(name: string, value: number): number {
    if (error !== "") {
      return 0;
    }
    if (name === "sin" || name === "cos" || name === "tan") {
      return trig(name, value);
    }
    if (
      name === "asin" ||
      name === "sin⁻¹" ||
      name === "acos" ||
      name === "cos⁻¹" ||
      name === "atan" ||
      name === "tan⁻¹"
    ) {
      const sine = name === "asin" || name === "sin⁻¹";
      const cosine = name === "acos" || name === "cos⁻¹";
      if ((sine || cosine) && Math.abs(value) > 1) {
        return fail("Not a real number");
      }
      const angle = sine
        ? Math.asin(value)
        : cosine
          ? Math.acos(value)
          : Math.atan(value);
      return degrees ? (angle * 180) / pi : angle;
    }
    if (name === "ln" || name === "log") {
      if (value <= 0) {
        return fail(value === 0 ? "Result is too large" : "Not a real number");
      }
      if (name === "ln") {
        return Math.log(value);
      }
      const result = Math.log10(value);
      const nearest = Math.round(result);
      return Math.abs(result - nearest) < 1e-12 && Math.pow(10, nearest) === value
        ? nearest
        : result;
    }
    if (name === "abs") {
      return Math.abs(value);
    }
    if (name === "exp") {
      return Math.exp(value);
    }
    return hyperbolic(name, value);
  }

  function trig(name: string, value: number): number {
    if (degrees && Math.abs(value) < 1e15) {
      let angle = value - Math.round(value / 360) * 360;
      if (angle < 0) {
        angle += 360;
      }
      if (name === "sin") {
        if (angle === 0 || angle === 180) {
          return 0;
        }
        if (angle === 90) {
          return 1;
        }
        if (angle === 270) {
          return -1;
        }
        if (angle === 30 || angle === 150) {
          return 0.5;
        }
        if (angle === 210 || angle === 330) {
          return -0.5;
        }
      } else if (name === "cos") {
        if (angle === 90 || angle === 270) {
          return 0;
        }
        if (angle === 0) {
          return 1;
        }
        if (angle === 180) {
          return -1;
        }
        if (angle === 60 || angle === 300) {
          return 0.5;
        }
        if (angle === 120 || angle === 240) {
          return -0.5;
        }
      } else {
        if (angle === 90 || angle === 270) {
          return fail("Undefined");
        }
        if (angle === 0 || angle === 180) {
          return 0;
        }
        if (angle === 45 || angle === 225) {
          return 1;
        }
        if (angle === 135 || angle === 315) {
          return -1;
        }
      }
    }
    const radians = degrees ? (value * pi) / 180 : value;
    return name === "sin"
      ? Math.sin(radians)
      : name === "cos"
        ? Math.cos(radians)
        : Math.tan(radians);
  }

  function hyperbolic(name: string, value: number): number {
    const magnitude = Math.abs(value);
    const sign = value < 0 ? -1 : 1;
    if (name === "atanh" || name === "tanh⁻¹") {
      if (magnitude >= 1) {
        return fail(magnitude === 1 ? "Result is too large" : "Not a real number");
      }
      if (magnitude < 1e-8) {
        return value;
      }
      return sign * 0.5 * Math.log((1 + magnitude) / (1 - magnitude));
    }
    if (name === "asinh" || name === "sinh⁻¹") {
      if (magnitude < 1e-8) {
        return value;
      }
      const result =
        magnitude > 1e8
          ? Math.log(magnitude) + Math.log(2)
          : Math.log(magnitude + Math.sqrt(magnitude * magnitude + 1));
      return sign * result;
    }
    if (name === "acosh" || name === "cosh⁻¹") {
      if (value < 1) {
        return fail("Not a real number");
      }
      return value > 1e8
        ? Math.log(value) + Math.log(2)
        : Math.log(value + Math.sqrt((value - 1) * (value + 1)));
    }
    if (name === "tanh") {
      if (magnitude < 1e-8) {
        return value;
      }
      const reduced = Math.exp(-2 * magnitude);
      return (sign * (1 - reduced)) / (1 + reduced);
    }
    const exponential = Math.exp(magnitude);
    if (name === "sinh") {
      return magnitude < 1e-8 ? value : (sign * (exponential - 1 / exponential)) / 2;
    }
    return (exponential + 1 / exponential) / 2;
  }

  function factorial(value: number): number {
    if (value < 0 || Math.trunc(value) !== value) {
      return fail("Factorial needs a whole number");
    }
    if (value > 170) {
      return fail("Result is too large");
    }
    let result = 1;
    for (let factor = 2; factor <= value; factor += 1) {
      result *= factor;
    }
    return result;
  }

  function parseNumber(): number {
    skipSpaces();
    let value = 0;
    let count = 0;
    let next = source.charAt(position);
    while (position < source.length && digit(next)) {
      value = value * 10 + (next.charCodeAt(0) - 48);
      position += 1;
      count += 1;
      next = source.charAt(position);
    }
    if (next === ".") {
      position += 1;
      next = source.charAt(position);
      let scale = 0.1;
      while (position < source.length && digit(next)) {
        value += (next.charCodeAt(0) - 48) * scale;
        scale /= 10;
        position += 1;
        count += 1;
        next = source.charAt(position);
      }
    }
    if (count === 0) {
      return badNumber();
    }
    if (next !== "E") {
      return value;
    }
    position += 1;
    const negative = take("-") || take("−");
    if (!negative) {
      take("+");
    }
    let exponent = 0;
    const start = position;
    next = source.charAt(position);
    while (position < source.length && digit(next) && exponent < 100000) {
      exponent = exponent * 10 + (next.charCodeAt(0) - 48);
      position += 1;
      next = source.charAt(position);
    }
    if (start === position) {
      return badNumber();
    }
    return value * Math.pow(10, negative ? -exponent : exponent);
  }

  function badNumber(): number {
    return fail(
      position >= source.length
        ? "Incomplete expression"
        : "Cannot read this expression"
    );
  }

  return evaluate();
}

function formatDecimal(value: number, places: number): string {
  const multiplier = Math.pow(10, places);
  const scaled = Math.round(Math.abs(value) * multiplier);
  const sign = value < 0 && scaled !== 0 ? "-" : "";
  const whole = Math.floor(scaled / multiplier);
  const fraction = scaled - whole * multiplier;
  if (fraction === 0) {
    return sign + String(whole);
  }
  let tail = String(fraction);
  while (tail.length < places) {
    tail = "0" + tail;
  }
  while (tail.charAt(tail.length - 1) === "0") {
    tail = tail.slice(0, tail.length - 1);
  }
  return sign + String(whole) + "." + tail;
}

export function formatNumber(value: number): string {
  const magnitude = Math.abs(value);
  if (magnitude !== 0 && (magnitude >= 1e15 || magnitude < 1e-9)) {
    let mantissa = magnitude;
    let exponent = 0;
    while (mantissa >= 10) {
      mantissa /= 10;
      exponent += 1;
    }
    while (mantissa < 1) {
      mantissa *= 10;
      exponent -= 1;
    }
    const rounded = formatDecimal(mantissa, 9);
    const sign = value < 0 ? "-" : "";
    return rounded === "10"
      ? sign + "1e" + String(exponent + 1)
      : sign + rounded + "e" + String(exponent);
  }
  let digits = 1;
  let bound = 10;
  while (magnitude >= bound && digits < 15) {
    bound *= 10;
    digits += 1;
  }
  return formatDecimal(value, Math.max(0, 10 - digits));
}
