import { createRoot } from "react";
import { Tabs, Tab, Button } from "@mui/material";
import "../modes.css";
import { localTime, parseJson, signal } from "ziran";
import { service } from "ziran";
import { modes } from "ziran/app/protocol";
import { isObject } from "ziran/json/json";
import { documentClient } from "ziran/storage/client";
import type { DocumentVersion, DocumentWrite } from "ziran/storage/client";
import { dayOrdinal } from "ziran/time/calendar";
import {
  encodeStopwatch,
  parseStopwatch,
  resetStopwatch,
  stopwatchText,
  toggleStopwatch,
  twoDigits
} from "./stopwatch";
import type { Stopwatch } from "./stopwatch";
import "./clock.css";

const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];
const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];
const documents = documentClient("", service("storage"));
const filename = "stopwatch.txt";
const showStopwatch = signal(false);
const display = signal("");
const date = signal("");
const status = signal("");
const canChange = signal(false);
const running = signal(false);
let current = resetStopwatch();
let draft = current;
let disk: DocumentVersion | undefined;
let pending: DocumentWrite | undefined;
let lastBucket = -1;

function refresh(): void {
  if (!documents.ready()) {
    if (documents.failed()) {
      status.value = "Could not open stopwatch storage";
    }
    return;
  }
  const stored = documents.read(filename);
  if (!stored.ok) {
    status.value = "Could not open the saved stopwatch";
    return;
  }
  disk = stored.missing ? { missing: true } : { text: stored.text };
  const value = stored.missing ? resetStopwatch() : parseStopwatch(stored.text);
  if (value === undefined) {
    status.value = "Could not read the saved stopwatch. Reset will clear it.";
    current = resetStopwatch();
  } else {
    current = value;
  }
  running.value = current.running;
  canChange.value = true;
}

function draw(now: number): void {
  if (showStopwatch.value) {
    display.value = stopwatchText(pending === undefined ? current : draft, now);
    date.value = "";
  } else {
    const time = localTime(Math.floor(now / 1000));
    const number = time.year * 10000 + time.month * 100 + time.day;
    const weekday = (((dayOrdinal(number) + 4) % 7) + 7) % 7;
    display.value =
      twoDigits(time.hour) +
      ":" +
      twoDigits(time.minute) +
      ":" +
      twoDigits(time.second);
    date.value =
      weekdays[weekday] +
      ", " +
      String(time.day) +
      " " +
      months[time.month - 1] +
      " " +
      String(time.year);
  }
}

function frame(): void {
  if (disk === undefined || (!canChange.value && pending === undefined)) {
    refresh();
  }
  if (pending !== undefined) {
    if (pending.done()) {
      current = draft;
      disk = { text: encodeStopwatch(current) };
      pending = undefined;
      canChange.value = true;
    } else if (pending.conflict() || pending.failed()) {
      status.value = pending.conflict()
        ? "Another window changed the stopwatch"
        : "Could not save the stopwatch";
      pending = undefined;
      refresh();
    }
    if (pending === undefined) {
      running.value = current.running;
    }
  }
  const now = Date.now();
  const bucket = Math.floor(now / (showStopwatch.value ? 100 : 1000));
  if (bucket !== lastBucket) {
    lastBucket = bucket;
    draw(now);
  }
}

function switchView(stopwatch: boolean): void {
  showStopwatch.value = stopwatch;
  lastBucket = -1;
  frame();
}

function change(reset: boolean): void {
  if (pending !== undefined || disk === undefined) {
    return;
  }
  const now = Date.now();
  draft = reset ? resetStopwatch() : toggleStopwatch(current, now);
  pending = documents.writeIf(filename, encodeStopwatch(draft), disk);
  if (pending === undefined) {
    status.value = "Could not save the stopwatch";
  } else {
    status.value = "";
    running.value = draft.running;
    canChange.value = false;
    draw(now);
  }
}

function Clock() {
  return (
    <main className="clock-root" onFrame={frame}>
      <div className="clock-panel">
        <Tabs
          className="werk-tabs"
          value={showStopwatch.value ? 1 : 0}
          onChange={(_, value) => switchView(value === 1)}
        >
          <Tab value={0} label="Clock" />
          <Tab value={1} label="Stopwatch" />
        </Tabs>
        <div className="clock-face">
          <p id="clock-display">{display.value}</p>
          {showStopwatch.value ? (
            <div className="clock-row">
              <Button
                type="button"
                variant="contained"
                color={running.value ? "error" : "primary"}
                disabled={!canChange.value}
                onClick={() => change(false)}
              >
                {running.value ? "Stop" : "Start"}
              </Button>
              <Button
                type="button"
                disabled={!canChange.value}
                onClick={() => change(true)}
              >
                Reset
              </Button>
            </div>
          ) : (
            <p id="clock-date">{date.value}</p>
          )}
          <p className="clock-status" role="status">
            {status.value}
          </p>
        </div>
      </div>
    </main>
  );
}

const renderView = createRoot(Clock);

export function hostedView() {
  return renderView();
}

export function hostedCommand(raw: string): string | undefined {
  const message = parseJson(raw);
  if (!message.ok || !isObject(message.value) || message.value.mode !== modes.save) {
    return undefined;
  }
  frame();
  return JSON.stringify({ reply: pending === undefined ? "saved" : "failed" });
}
