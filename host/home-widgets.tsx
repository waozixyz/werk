import { localTime } from "ziran";
import type { ImageHandle } from "ziran";
import { dayOrdinal, lastDayOfMonth, weekday } from "../../../../modules/time/calendar";
import { clockText } from "../../../../modules/time/time";
import type { HomeTool } from "./catalog";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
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

interface Snapshot {
  time: string;
  date: string;
  month: string;
  days: number[];
  labels: string[];
  today: number;
}

function snapshot(seconds: number): Snapshot {
  const now = localTime(seconds);
  const base = now.year * 10000 + now.month * 100;
  const first = Math.min(
    Math.max(1, now.day - 3),
    lastDayOfMonth(now.year, now.month) - 6
  );
  const start = weekday(dayOrdinal(base + first));
  const month = months[now.month - 1];
  const days: number[] = [];
  const labels: string[] = [];
  for (let at = 0; at < 7; at++) {
    days.push(first + at);
    labels.push(weekdays[(start + at) % 7].slice(0, 1));
  }
  return {
    time: clockText(now.hour * 60 + now.minute),
    date:
      weekdays[weekday(dayOrdinal(base + now.day))] +
      ", " +
      month.slice(0, 3) +
      " " +
      now.day,
    month: month + " " + now.year,
    days,
    labels,
    today: now.day
  };
}

function Clock(props: { seconds: number; narrow: boolean }) {
  const current = snapshot(props.seconds);
  return (
    <div className="werk-widget-clock">
      <span className={props.narrow ? "werk-clock-small" : "werk-clock-time"}>
        {current.time}
      </span>
      <span className="werk-widget-date">{current.date}</span>
      <div className="werk-clock-arc" aria-hidden="true">
        <div className="werk-clock-dot" />
      </div>
      <div className="werk-clock-horizon" aria-hidden="true" />
    </div>
  );
}

function Calendar(props: { seconds: number }) {
  const current = snapshot(props.seconds);
  return (
    <div className="werk-widget-calendar">
      <span className="werk-widget-date">{current.month}</span>
      <span className="werk-calendar-date">{current.date}</span>
      <div className="werk-week">
        {current.days.map((day, at) => (
          <div className="werk-week-day" key={day}>
            <span>{current.labels[at]}</span>
            <span
              className={day === current.today ? "werk-day-current" : "werk-day-number"}
            >
              {day}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Photos(props: { images: ImageHandle[] }) {
  return (
    <div className="werk-widget-photos">
      <img src={props.images[0]} alt="Photo preview" className="werk-photo" />
      <img
        when={props.images.length > 1}
        src={props.images[1]}
        alt="Photo preview"
        className="werk-photo"
      />
    </div>
  );
}

export function HomeWidget(props: {
  tool: HomeTool;
  open: (id: string) => void;
  seconds: number;
  width: number;
  key: string;
  previews: ImageHandle[];
}) {
  const id = props.tool.id;
  const gallery = id === "gallery";
  const photos = gallery && props.previews.length > 0;
  return (
    <button
      id={"werk-widget-" + id}
      key={props.key}
      className={"werk-card werk-widget" + (id === "pass" ? " werk-card-accent" : "")}
      style={"width:" + props.width + "px"}
      aria-label={props.tool.name}
      name={props.tool.name}
      onClick={() => props.open(id)}
    >
      <span className="werk-widget-title">{props.tool.name}</span>
      {id === "clock" ? (
        <Clock seconds={props.seconds} narrow={props.width < 180} />
      ) : id === "calendar" ? (
        <Calendar seconds={props.seconds} />
      ) : photos ? (
        <Photos images={props.previews} />
      ) : (
        <div className="werk-widget-art">
          <img src={props.tool.artwork} alt="" className="werk-widget-image" />
          <span className="werk-widget-detail">
            {gallery ? "Choose a folder" : props.tool.detail}
          </span>
        </div>
      )}
    </button>
  );
}
