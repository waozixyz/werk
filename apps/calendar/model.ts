import { parseJson } from "ziran";
import { isObject } from "../../../../../modules/json/json";
import {
  calendarDate,
  dayOrdinal,
  lastDayOfMonth
} from "../../../../../modules/time/calendar";
import { clockMinute, clockText } from "../../../../../modules/time/time";
import { byteLength } from "../../../../../modules/text/utf8";

export interface Event {
  id: number;
  y: number;
  m: number;
  d: number;
  all_day: boolean;
  start: number;
  end: number;
  repeat: number;
  color: number;
  title: string;
  location: string;
  notes: string;
}

export interface Calendar {
  v: number;
  next_id: number;
  week_starts_monday: boolean;
  default_view: number;
  events: Event[];
}

export interface Occurrence {
  event: Event;
  date: number;
}

export const maxEvents = 256;
export const months = [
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
export const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday"
];
export const recurrences = ["Once", "Daily", "Weekly", "Monthly", "Yearly"];
export const colors = ["Blue", "Green", "Amber", "Red", "Purple", "Teal"];
export const swatches = [
  "#3880db",
  "#339b62",
  "#d29c21",
  "#d1474d",
  "#8a5cc7",
  "#2499a8"
];

export function emptyCalendar(): Calendar {
  return { v: 1, next_id: 1, week_starts_monday: false, default_view: 0, events: [] };
}

export function calendarYear(date: number): number {
  return Math.floor(date / 10000);
}

export function calendarMonth(date: number): number {
  return Math.floor(date / 100) % 100;
}

export function civil(year: number, month: number, day: number): number {
  return 10000 * year + 100 * month + day;
}

export function eventDate(event: Event): number {
  return civil(event.y, event.m, event.d);
}

export function validDate(year: number, month: number, day: number): boolean {
  return (
    year >= 1 &&
    year <= 9999 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= lastDayOfMonth(year, month)
  );
}

export function weekday(day: number): number {
  return (((day + 4) % 7) + 7) % 7;
}

export function beginningOfWeek(ordinal: number, monday: boolean): number {
  const offset = weekday(ordinal);
  return ordinal - (monday ? (offset + 6) % 7 : offset);
}

export function dateGrid(date: number, monday: boolean, month: boolean): number[][] {
  const first = month ? civil(calendarYear(date), calendarMonth(date), 1) : date;
  const start = beginningOfWeek(dayOrdinal(first), monday);
  const grid: number[][] = [];
  const rows = month ? 6 : 1;
  for (let row = 0; row < rows; row += 1) {
    const days: number[] = [];
    for (let day = 0; day < 7; day += 1) {
      days.push(calendarDate(start + row * 7 + day));
    }
    grid.push(days);
  }
  return grid;
}

export function stepMonth(date: number, delta: number): number {
  const total = calendarYear(date) * 12 + calendarMonth(date) - 1 + delta;
  const year = Math.floor(total / 12);
  const month = total - year * 12 + 1;
  return civil(year, month, Math.min(date % 100, lastDayOfMonth(year, month)));
}

export function parseDate(text: string): number {
  if (text.length !== 10 || text.charAt(4) !== "-" || text.charAt(7) !== "-") {
    return 0;
  }
  let result = 0;
  for (let index = 0; index < 10; index += 1) {
    if (index !== 4 && index !== 7) {
      const digit = text.charCodeAt(index) - 48;
      if (digit < 0 || digit > 9) {
        return 0;
      }
      result = result * 10 + digit;
    }
  }
  return validDate(calendarYear(result), calendarMonth(result), result % 100)
    ? result
    : 0;
}

export function isoDate(date: number): string {
  const asText = String(date + 100000000).slice(1);
  return asText.slice(0, 4) + "-" + asText.slice(4, 6) + "-" + asText.slice(6);
}

export function longDate(date: number): string {
  return (
    weekdays[weekday(dayOrdinal(date))] +
    ", " +
    String(date % 100) +
    " " +
    months[calendarMonth(date) - 1] +
    " " +
    String(calendarYear(date))
  );
}

export function parseTime(text: string): number {
  return clockMinute(text.length === 4 ? "0" + text : text);
}

export function eventTimes(event: Event): string {
  return event.all_day
    ? "All day"
    : clockText(event.start) +
        " – " +
        (event.end === 1440 ? "24:00" : clockText(event.end));
}

export function occurs(event: Event, date: number, ordinal: number): boolean {
  const first = eventDate(event);
  if (date < first) {
    return false;
  }
  if (event.repeat === 0) {
    return date === first;
  }
  if (event.repeat === 1) {
    return true;
  }
  if (event.repeat === 2) {
    return (ordinal - dayOrdinal(first)) % 7 === 0;
  }
  const month = calendarMonth(date);
  if (event.repeat === 4 && month !== event.m) {
    return false;
  }
  const day = Math.min(event.d, lastDayOfMonth(calendarYear(date), month));
  return date % 100 === day;
}

function before(first: Event, other: Event): boolean {
  if (first.all_day !== other.all_day) {
    return first.all_day;
  }
  if (!first.all_day && first.start !== other.start) {
    return first.start < other.start;
  }
  return first.id < other.id;
}

export function eventsOn(calendar: Calendar, date: number): Event[] {
  const result: Event[] = [];
  const ordinal = dayOrdinal(date);
  for (let i = 0; i < calendar.events.length; i += 1) {
    const event = calendar.events[i];
    if (occurs(event, date, ordinal)) {
      let index = result.length;
      result.push(event);
      while (index > 0 && before(event, result[index - 1])) {
        result[index] = result[index - 1];
        index -= 1;
      }
      result[index] = event;
    }
  }
  return result;
}

export function hasEvents(calendar: Calendar, date: number): boolean {
  const ordinal = dayOrdinal(date);
  for (let index = 0; index < calendar.events.length; index += 1) {
    if (occurs(calendar.events[index], date, ordinal)) {
      return true;
    }
  }
  return false;
}

function folded(text: string): string {
  let result = "";
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    result +=
      code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : text.charAt(index);
  }
  return result;
}

export function agenda(
  calendar: Calendar,
  start: number,
  horizon: number,
  query: string
): Occurrence[] {
  const result: Occurrence[] = [];
  if (query !== "") {
    const term = folded(query);
    for (let i = 0; i < calendar.events.length && result.length < 128; i += 1) {
      const event = calendar.events[i];
      if (
        !folded(event.title).includes(term) &&
        !folded(event.location).includes(term) &&
        !folded(event.notes).includes(term)
      ) {
        continue;
      }
      const date = eventDate(event);
      let index = result.length;
      const found: Occurrence = { event, date };
      result.push(found);
      while (
        index > 0 &&
        (date < result[index - 1].date ||
          (date === result[index - 1].date && before(event, result[index - 1].event)))
      ) {
        result[index] = result[index - 1];
        index -= 1;
      }
      result[index] = found;
    }
    return result;
  }
  const first = dayOrdinal(start);
  for (let day = 0; day < horizon && result.length < 128; day += 1) {
    const date = calendarDate(first + day);
    const events = eventsOn(calendar, date);
    for (
      let index = 0;
      index < events.length && index < 64 && result.length < 128;
      index += 1
    ) {
      result.push({ event: events[index], date });
    }
  }
  return result;
}

function integer(value: unknown, otherwise: number): number {
  return typeof value === "number" && value >= -2147483648 && value <= 2147483647
    ? Math.trunc(value)
    : otherwise;
}

function text(value: unknown, limit: number): string {
  if (typeof value !== "string" || value.includes("\0")) {
    return "";
  }
  let end = value.length;
  while (end > 0 && byteLength(value.slice(0, end)) >= limit) {
    end -= 1;
  }
  return value.slice(0, end);
}

export function readCalendar(wire: string): Calendar | undefined {
  const parsed = parseJson(wire);
  if (!parsed.ok || !isObject(parsed.value)) {
    return undefined;
  }
  const source = parsed.value;
  const calendar = emptyCalendar();
  calendar.next_id = Math.max(1, integer(source.next_id, 1));
  calendar.week_starts_monday = source.week_starts_monday === true;
  const view = integer(source.default_view, 0);
  calendar.default_view = view >= 0 && view <= 2 ? view : 0;
  if (!Array.isArray(source.events)) {
    return calendar;
  }
  for (
    let index = 0;
    index < source.events.length && calendar.events.length < maxEvents;
    index += 1
  ) {
    const item: unknown = source.events[index];
    if (!isObject(item)) {
      continue;
    }
    const y = integer(item.y, 2026),
      m = integer(item.m, 1),
      d = integer(item.d, 1);
    const title = text(item.title, 128);
    if (!validDate(y, m, d) || title === "") {
      continue;
    }
    const repeat = integer(item.repeat, 0),
      color = integer(item.color, 0);
    const id = integer(item.id, 0);
    const event: Event = {
      id: id > 0 ? id : calendar.next_id,
      y,
      m,
      d,
      all_day: item.all_day === true,
      start: integer(item.start, 540),
      end: integer(item.end, 600),
      repeat: repeat >= 0 && repeat < recurrences.length ? repeat : 0,
      color: color >= 0 && color < colors.length ? color : 0,
      title,
      location: text(item.location, 128),
      notes: text(item.notes, 256)
    };
    calendar.next_id = Math.max(calendar.next_id, event.id + 1);
    calendar.events.push(event);
  }
  return calendar;
}

export function writeCalendar(calendar: Calendar): string {
  return JSON.stringify(calendar) + "\n";
}
