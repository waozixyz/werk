export interface Stopwatch {
  running: boolean;
  started: number;
  elapsed: number;
}

export function resetStopwatch(): Stopwatch {
  return { running: false, started: 0, elapsed: 0 };
}

function integer(text: string): number {
  if (text === "" || text === "-") {
    return NaN;
  }
  const negative = text.charAt(0) === "-";
  let result = 0;
  for (let i = negative ? 1 : 0; i < text.length; i += 1) {
    const digit = text.charCodeAt(i) - 48;
    if (digit < 0 || digit > 9) {
      return NaN;
    }
    result = result * 10 + digit;
    if (result > 9007199254740991) {
      return NaN;
    }
  }
  return negative ? -result : result;
}

// stopwatch.txt contains the running flag, Unix start time, and elapsed
// duration. Both times are stored as integer milliseconds.
export function parseStopwatch(text: string): Stopwatch | undefined {
  const first = text.indexOf(" ");
  const second = first < 0 ? -1 : text.indexOf(" ", first + 1);
  if (first < 0 || second < 0) {
    return undefined;
  }
  const flag = text.slice(0, first);
  const started = integer(text.slice(first + 1, second));
  const elapsed = integer(text.slice(second + 1));
  if ((flag !== "0" && flag !== "1") || started !== started || elapsed !== elapsed) {
    return undefined;
  }
  return { running: flag === "1", started, elapsed };
}

export function encodeStopwatch(value: Stopwatch): string {
  return (
    (value.running ? "1" : "0") +
    " " +
    String(value.started) +
    " " +
    String(value.elapsed)
  );
}

export function elapsedAt(value: Stopwatch, now: number): number {
  return value.running ? value.elapsed + (now - value.started) : value.elapsed;
}

export function toggleStopwatch(value: Stopwatch, now: number): Stopwatch {
  return value.running
    ? { running: false, started: value.started, elapsed: elapsedAt(value, now) }
    : { running: true, started: now, elapsed: value.elapsed };
}

export function twoDigits(value: number): string {
  return (value < 10 ? "0" : "") + String(value);
}

export function stopwatchText(value: Stopwatch, now: number): string {
  const tenths = Math.floor(Math.max(0, elapsedAt(value, now)) / 100);
  const seconds = Math.floor(tenths / 10);
  const minutes = Math.floor(seconds / 60);
  const first =
    minutes >= 60
      ? String(Math.floor(minutes / 60)) + ":" + twoDigits(minutes % 60)
      : String(minutes);
  return first + ":" + twoDigits(seconds % 60) + "." + String(tenths % 10);
}
