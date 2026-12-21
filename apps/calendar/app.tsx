import { Snackbar } from "ziran/mui/snackbar";
import { createRoot } from "react";
import {
  InputBase,
  Checkbox,
  NativeSelect,
  TextareaAutosize,
  ButtonBase,
  Tabs,
  Tab
} from "@mui/material";
import "../modes.css";
import { parseJson, signal } from "ziran";
import { focus } from "ziran";
import { service } from "ziran";
import { modes } from "ziran/app/protocol";
import { isObject } from "ziran/json/json";
import { documentClient } from "ziran/storage/client";
import type { DocumentVersion, DocumentWrite } from "ziran/storage/client";
import { calendarDate, dayOrdinal } from "ziran/time/calendar";
import { clockText, today } from "ziran/time/time";
import { byteLength } from "ziran/text/utf8";
import {
  agenda,
  calendarMonth,
  calendarYear,
  colors,
  dateGrid,
  emptyCalendar,
  eventDate,
  eventsOn,
  eventTimes,
  hasEvents,
  isoDate,
  longDate,
  maxEvents,
  months,
  parseDate,
  parseTime,
  readCalendar,
  recurrences,
  stepMonth,
  swatches,
  weekdays,
  writeCalendar
} from "./model";
import type { Calendar, Event, Occurrence } from "./model";
import "./calendar.css";

interface Draft {
  id: number;
  title: string;
  location: string;
  notes: string;
  date: string;
  start: string;
  end: string;
  allDay: boolean;
  repeat: number;
  color: number;
}

const documents = documentClient("", service("storage"));
const filename = "calendar.json";
const startDate = today();
const saved = signal(emptyCalendar());
const view = signal(0);
const selected = signal(startDate);
const shown = signal(startDate);
const query = signal("");
const draft = signal<Draft | undefined>(undefined);
const status = signal("");
const busy = signal(true);
const confirming = signal(false);
let version: DocumentVersion | undefined;
let pending: DocumentWrite | undefined;
let proposal: Calendar | undefined;
let afterSave: (() => void) | undefined;
let loaded = false;
let loadProblem = "";
let todayValue = startDate;
let clockCheck = 0;

/** Loading retries every frame. Report each problem once. */
function loadFailed(problem: string): void {
  if (loadProblem !== problem) {
    loadProblem = problem;
    status.value = problem;
  }
}

function load(): void {
  if (!documents.ready()) {
    if (documents.failed()) {
      loadFailed("Could not open Calendar storage");
    }
    return;
  }
  const stored = documents.read(filename);
  if (!stored.ok) {
    loadFailed("Could not open saved events");
    return;
  }
  const calendar = stored.missing ? emptyCalendar() : readCalendar(stored.text);
  if (calendar === undefined) {
    loadFailed("Could not read saved events");
    return;
  }
  version = stored.missing ? { missing: true } : { text: stored.text };
  saved.value = calendar;
  view.value = calendar.default_view;
  loaded = true;
  loadProblem = "";
  busy.value = false;
}

function frame(): boolean {
  const opening = !loaded;
  if (opening) {
    load();
  }
  if (pending !== undefined && proposal !== undefined) {
    if (pending.done()) {
      version = { text: writeCalendar(proposal) };
      saved.value = proposal;
      view.value = proposal.default_view;
      pending = undefined;
      proposal = undefined;
      busy.value = false;
      if (afterSave !== undefined) {
        afterSave();
      }
      afterSave = undefined;
    } else if (pending.failed() || pending.conflict()) {
      const conflict = pending.conflict();
      pending = undefined;
      proposal = undefined;
      afterSave = undefined;
      busy.value = false;
      if (conflict) {
        load();
      }
      status.value = conflict
        ? "Another window changed the calendar. Review your edit and save again."
        : "Could not save the calendar";
    }
    return true;
  }
  const now = Math.floor(Date.now() / 60000);
  if (now !== clockCheck) {
    clockCheck = now;
    const date = today();
    if (todayValue !== date) {
      todayValue = date;
      return true;
    }
  }
  return opening;
}

function persist(calendar: Calendar, success: () => void): void {
  if (busy.value || version === undefined) {
    return;
  }
  pending = documents.writeIf(filename, writeCalendar(calendar), version);
  if (pending === undefined) {
    status.value = "Could not save the calendar";
  } else {
    status.value = "";
    proposal = calendar;
    afterSave = success;
    busy.value = true;
  }
}

function snapshot(
  events: Event[],
  next: number,
  monday: boolean,
  mode: number
): Calendar {
  return {
    v: 1,
    next_id: next,
    week_starts_monday: monday,
    default_view: mode,
    events
  };
}

function changeView(mode: number): void {
  if (mode === view.value) {
    return;
  }
  const calendar = saved.value;
  persist(
    snapshot(calendar.events, calendar.next_id, calendar.week_starts_monday, mode),
    () => {}
  );
}

function toggleWeek(): void {
  const calendar = saved.value;
  persist(
    snapshot(
      calendar.events,
      calendar.next_id,
      !calendar.week_starts_monday,
      view.value
    ),
    () => {}
  );
}

function choose(date: number): void {
  if (calendarYear(date) >= 1 && calendarYear(date) <= 9999) {
    selected.value = date;
    shown.value = date;
  }
}

function navigate(delta: number): void {
  if (view.value === 0) {
    const next = stepMonth(shown.value, delta);
    if (calendarYear(next) >= 1 && calendarYear(next) <= 9999) {
      shown.value = next;
    }
  } else {
    choose(calendarDate(dayOrdinal(selected.value) + delta * 7));
  }
}

function openEditor(event: Event | undefined, date: number): void {
  if (busy.value) {
    return;
  }
  status.value = "";
  confirming.value = false;
  draft.value =
    event === undefined
      ? {
          id: 0,
          title: "",
          location: "",
          notes: "",
          date: isoDate(date),
          start: "09:00",
          end: "10:00",
          allDay: false,
          repeat: 0,
          color: 0
        }
      : {
          id: event.id,
          title: event.title,
          location: event.location,
          notes: event.notes,
          date: isoDate(eventDate(event)),
          start: clockText(event.start),
          end: clockText(Math.min(event.end, 1439)),
          allDay: event.all_day,
          repeat: event.repeat,
          color: event.color
        };
  focus("calendar-title");
}

function closeEditor(): void {
  if (busy.value) {
    return;
  }
  draft.value = undefined;
  confirming.value = false;
  status.value = "";
}

function field(change: (item: Draft) => void): void {
  const item = draft.value;
  if (item === undefined || busy.value) {
    return;
  }
  const updated: Draft = {
    id: item.id,
    title: item.title,
    location: item.location,
    notes: item.notes,
    date: item.date,
    start: item.start,
    end: item.end,
    allDay: item.allDay,
    repeat: item.repeat,
    color: item.color
  };
  change(updated);
  draft.value = updated;
}

function changeDate(delta: number): void {
  field((item) => {
    const date = parseDate(item.date);
    if (date === 0) {
      return;
    }
    const next = calendarDate(dayOrdinal(date) + delta);
    if (calendarYear(next) >= 1 && calendarYear(next) <= 9999) {
      item.date = isoDate(next);
    }
  });
}

function commit(remove: boolean): void {
  const item = draft.value;
  if (item === undefined || busy.value) {
    return;
  }
  const calendar = saved.value;
  let next = calendar.next_id;
  const events: Event[] = [];
  let updated = false;
  if (remove) {
    for (let index = 0; index < calendar.events.length; index += 1) {
      const event = calendar.events[index];
      if (!updated && event.id === item.id) {
        updated = true;
      } else {
        events.push(event);
      }
    }
  } else {
    const date = parseDate(item.date);
    const start = item.allDay ? 540 : parseTime(item.start);
    const end = item.allDay ? 600 : parseTime(item.end);
    if (item.title === "") {
      status.value = "Please enter an event title.";
    } else if (date === 0) {
      status.value = "Date must be YYYY-MM-DD.";
    } else if (start < 0 || end < 0) {
      status.value = "Times must be HH:MM (24-hour).";
    } else if (end < start) {
      status.value = "End time must be after start time.";
    } else if (item.id === 0 && calendar.events.length >= maxEvents) {
      status.value = "Calendar event limit reached.";
    } else {
      const event: Event = {
        id: item.id === 0 ? next : item.id,
        y: calendarYear(date),
        m: calendarMonth(date),
        d: date % 100,
        all_day: item.allDay,
        start,
        end,
        repeat: item.repeat,
        color: item.color,
        title: item.title,
        location: item.location,
        notes: item.notes
      };
      for (let index = 0; index < calendar.events.length; index += 1) {
        const before = calendar.events[index];
        if (!updated && before.id === item.id) {
          events.push(event);
          updated = true;
        } else {
          events.push(before);
        }
      }
      if (item.id === 0) {
        events.push(event);
        updated = true;
        next += 1;
      }
    }
    if (!updated && status.value !== "") {
      return;
    }
  }
  if (!updated) {
    status.value = "This event was removed in another window";
    return;
  }
  persist(snapshot(events, next, calendar.week_starts_monday, view.value), () => {
    if (!remove) {
      choose(parseDate(item.date));
    }
    closeEditor();
  });
}

function EventButton({
  event,
  date,
  showDate
}: {
  event: Event;
  date: number;
  showDate: boolean;
}) {
  return (
    <ButtonBase
      key={event.id + "-" + date}
      className={
        event.location === ""
          ? "calendar-event"
          : "calendar-event calendar-event-location"
      }
      type="button"
      title={event.title}
      style={"border-left-color:" + swatches[event.color]}
      onClick={() => openEditor(event, date)}
    >
      <strong>{event.title}</strong>
      <span>
        {(showDate ? longDate(date) + " · " : "") +
          eventTimes(event) +
          (event.repeat === 0 ? "" : " · " + recurrences[event.repeat])}
      </span>
      {event.location !== "" ? <span>{event.location}</span> : null}
    </ButtonBase>
  );
}

function DateRow({ days }: { days: number[] }) {
  return (
    <div className="calendar-grid-row" key={days[0]}>
      {days.map((date) => (
        <ButtonBase
          type="button"
          key={date}
          aria-label={longDate(date)}
          aria-pressed={date === selected.value}
          className={
            calendarMonth(date) === calendarMonth(shown.value)
              ? "calendar-day"
              : "calendar-day calendar-other"
          }
          onClick={() => choose(date)}
        >
          <span className={date === todayValue ? "calendar-today" : ""}>
            {String(date % 100)}
          </span>
          {hasEvents(saved.value, date) ? (
            <span aria-label="Has events" className="calendar-dot">
              •
            </span>
          ) : null}
        </ButtonBase>
      ))}
    </div>
  );
}

function CalendarGrid() {
  const monday = saved.value.week_starts_monday;
  const days = dateGrid(shown.value, monday, true);
  const labels = [0, 1, 2, 3, 4, 5, 6];
  return (
    <div className="calendar-grid">
      <div className="calendar-grid-row calendar-weekdays">
        {labels.map((offset) => (
          <span key={offset}>
            {weekdays[(offset + (monday ? 1 : 0)) % 7].slice(0, 3)}
          </span>
        ))}
      </div>
      {days.map((row) => (
        <DateRow days={row} />
      ))}
    </div>
  );
}

function EventsOnDay({ events, date }: { events: Event[]; date: number }) {
  if (events.length === 0) {
    return <p>No events</p>;
  }
  return (
    <div className="calendar-events">
      {events.map((event) => (
        <EventButton event={event} date={date} showDate={false} />
      ))}
    </div>
  );
}

function DayEvents({ date, week }: { date: number; week: boolean }) {
  const events = eventsOn(saved.value, date);
  return (
    <section key={date} className="calendar-events" aria-label={longDate(date)}>
      <div className="calendar-toolbar">
        {week ? (
          <ButtonBase
            type="button"
            aria-pressed={date === selected.value}
            onClick={() => choose(date)}
          >
            {longDate(date) + (date === todayValue ? " (Today)" : "")}
          </ButtonBase>
        ) : (
          <h2>{longDate(date)}</h2>
        )}
        <ButtonBase
          type="button"
          disabled={busy.value}
          onClick={() => openEditor(undefined, date)}
        >
          New event
        </ButtonBase>
      </div>
      <EventsOnDay events={events} date={date} />
    </section>
  );
}

function WeekEvents() {
  const days = dateGrid(selected.value, saved.value.week_starts_monday, false)[0];
  return (
    <div className="calendar-layout">
      {days.map((date) => (
        <DayEvents date={date} week={true} />
      ))}
    </div>
  );
}

function navigationLabel(date: number): string {
  if (view.value === 0) {
    return months[calendarMonth(date) - 1] + " " + String(calendarYear(date));
  }
  const week = dateGrid(date, saved.value.week_starts_monday, false)[0];
  const first = week[0];
  const last = week[6];
  return (
    String(first % 100) +
    " " +
    months[calendarMonth(first) - 1].slice(0, 3) +
    " – " +
    String(last % 100) +
    " " +
    months[calendarMonth(last) - 1].slice(0, 3) +
    " " +
    String(calendarYear(last))
  );
}

function AgendaResults({ events }: { events: Occurrence[] }) {
  if (events.length === 0) {
    return <p>{query.value === "" ? "No upcoming events" : "No matching events"}</p>;
  }
  return (
    <div className="calendar-events">
      {events.map((item) => (
        <EventButton event={item.event} date={item.date} showDate={true} />
      ))}
    </div>
  );
}

function Agenda() {
  const events = agenda(saved.value, todayValue, 60, query.value);
  return (
    <section className="calendar-events" aria-label="Agenda">
      <div className="calendar-toolbar">
        <InputBase
          type="search"
          aria-label="Search events"
          placeholder="Search events"
          value={query.value}
          onChange={(event) => {
            query.value = event.target.value;
          }}
        />
        <ButtonBase
          type="button"
          disabled={busy.value}
          onClick={() => openEditor(undefined, selected.value)}
        >
          New event
        </ButtonBase>
      </div>
      <AgendaResults events={events} />
    </section>
  );
}

function Editor({ item }: { item: Draft }) {
  return (
    <div className="calendar-editor">
      <h2>{item.id === 0 ? "New event" : "Edit event"}</h2>
      <label>
        <span>Title</span>
        <InputBase
          id="calendar-title"
          value={item.title}
          inputProps={{ maxLength: 127 }}
          onChange={(event) =>
            field((d) => {
              const value = event.target.value;
              if (byteLength(value) < 128) {
                d.title = value;
              }
            })
          }
        />
      </label>
      <label>
        <span>Date</span>
        <InputBase
          value={item.date}
          aria-label="Date"
          placeholder="YYYY-MM-DD"
          inputProps={{ maxLength: 10 }}
          onChange={(event) =>
            field((d) => {
              const value = event.target.value;
              d.date = value;
            })
          }
        />
      </label>
      <div className="calendar-toolbar">
        <ButtonBase type="button" onClick={() => changeDate(-1)}>
          Previous day
        </ButtonBase>
        <ButtonBase type="button" onClick={() => changeDate(1)}>
          Next day
        </ButtonBase>
        <label className="calendar-check">
          <Checkbox
            checked={item.allDay}
            onChange={(_, value) =>
              field((d) => {
                d.allDay = value;
              })
            }
          />
          <span>All day</span>
        </label>
      </div>
      {item.allDay ? null : (
        <div className="calendar-toolbar calendar-times">
          <label>
            <span>Start</span>
            <InputBase
              value={item.start}
              inputProps={{ maxLength: 5 }}
              placeholder="09:00"
              onChange={(event) =>
                field((d) => {
                  const value = event.target.value;
                  d.start = value;
                })
              }
            />
          </label>
          <label>
            <span>End</span>
            <InputBase
              value={item.end}
              inputProps={{ maxLength: 5 }}
              placeholder="10:00"
              onChange={(event) =>
                field((d) => {
                  const value = event.target.value;
                  d.end = value;
                })
              }
            />
          </label>
        </div>
      )}
      <label>
        <span>Location</span>
        <InputBase
          value={item.location}
          inputProps={{ maxLength: 127 }}
          onChange={(event) =>
            field((d) => {
              const value = event.target.value;
              if (byteLength(value) < 128) {
                d.location = value;
              }
            })
          }
        />
      </label>
      <label>
        <span>Notes</span>
        <TextareaAutosize
          minRows={3}
          value={item.notes}
          maxLength={255}
          onChange={(event) =>
            field((d) => {
              const value = event.target.value;
              if (byteLength(value) < 256) {
                d.notes = value;
              }
            })
          }
        />
      </label>
      <label>
        <span>Repeat</span>
        <NativeSelect
          value={String(item.repeat)}
          onChange={(event) =>
            field((d) => {
              d.repeat = Number(event.target.value);
            })
          }
        >
          {recurrences.map((repeat, index) => (
            <option key={repeat} value={String(index)}>
              {repeat}
            </option>
          ))}
        </NativeSelect>
      </label>
      <div className="calendar-swatches" aria-label="Event color">
        {colors.map((color, index) => (
          <ButtonBase
            key={color}
            type="button"
            aria-label={color}
            aria-pressed={item.color === index}
            title={color}
            style={"background-color:" + swatches[index]}
            onClick={() =>
              field((d) => {
                d.color = index;
              })
            }
          />
        ))}
      </div>
      {confirming.value ? (
        <div className="calendar-toolbar" role="alert">
          <span>Delete this event and all its occurrences?</span>
          <ButtonBase type="button" disabled={busy.value} onClick={() => commit(true)}>
            Delete event
          </ButtonBase>
          <ButtonBase
            type="button"
            onClick={() => {
              confirming.value = false;
            }}
          >
            Keep event
          </ButtonBase>
        </div>
      ) : (
        <div className="calendar-toolbar">
          <ButtonBase
            type="button"
            className="calendar-primary"
            disabled={busy.value}
            onClick={() => commit(false)}
          >
            Save
          </ButtonBase>
          <ButtonBase type="button" disabled={busy.value} onClick={closeEditor}>
            Cancel
          </ButtonBase>
          {item.id !== 0 ? (
            <ButtonBase
              type="button"
              disabled={busy.value}
              onClick={() => {
                confirming.value = true;
              }}
            >
              Delete
            </ButtonBase>
          ) : null}
        </div>
      )}
    </div>
  );
}

function Content() {
  const item = draft.value;
  if (item !== undefined) {
    return <Editor item={item} />;
  }
  const date = view.value === 0 ? shown.value : selected.value;
  return (
    <div className="calendar-layout">
      <Tabs
        className="werk-tabs"
        value={view.value}
        onChange={(_, value) => changeView(value)}
      >
        <Tab value={0} label="Month" disabled={busy.value} />
        <Tab value={1} label="Week" disabled={busy.value} />
        <Tab value={2} label="Agenda" disabled={busy.value} />
      </Tabs>
      {view.value === 2 ? (
        <Agenda />
      ) : (
        <div className="calendar-layout">
          <div className="calendar-toolbar calendar-navigation">
            <ButtonBase
              type="button"
              aria-label="Previous"
              onClick={() => navigate(-1)}
            >
              ‹
            </ButtonBase>
            <h2>{navigationLabel(date)}</h2>
            <ButtonBase type="button" aria-label="Next" onClick={() => navigate(1)}>
              ›
            </ButtonBase>
            <ButtonBase type="button" onClick={() => choose(todayValue)}>
              Today
            </ButtonBase>
            <ButtonBase
              type="button"
              title="First day of week"
              disabled={busy.value}
              onClick={toggleWeek}
            >
              {saved.value.week_starts_monday ? "Mon" : "Sun"}
            </ButtonBase>
          </div>
          {view.value === 0 ? (
            <div className="calendar-layout">
              <CalendarGrid />
              <DayEvents date={selected.value} week={false} />
            </div>
          ) : (
            <WeekEvents />
          )}
        </div>
      )}
    </div>
  );
}

function CalendarView() {
  return (
    <main
      className="calendar-root"
      onFrame={frame}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || draft.value === undefined) {
          return false;
        }
        closeEditor();
        return true;
      }}
    >
      <Content />
      <Snackbar
        id="calendar-status"
        open={() => status.value !== ""}
        message={() => status.value}
        autoHideDuration={6000}
        onClose={() => {
          status.value = "";
        }}
      />
    </main>
  );
}

const renderView = createRoot(CalendarView);

export function hostedView() {
  return renderView();
}

export function hostedCommand(raw: string): string | undefined {
  const message = parseJson(raw);
  if (!message.ok || !isObject(message.value)) {
    return undefined;
  }
  if (message.value.mode === modes.back && draft.value !== undefined) {
    closeEditor();
    return JSON.stringify({ reply: "handled" });
  }
  if (message.value.mode === modes.save) {
    frame();
    return JSON.stringify({ reply: pending === undefined ? "saved" : "failed" });
  }
  return undefined;
}
