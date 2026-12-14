import { Box, ButtonBase, Typography } from "@mui/material";
import { localTime } from "ziran";
import type { ImageHandle } from "ziran";
import { dayOrdinal, lastDayOfMonth, weekday } from "ziran/time/calendar";
import { clockText } from "ziran/time/time";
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

function Clock(props: { seconds: number; narrow: boolean; color: string }) {
  const current = snapshot(props.seconds);
  return (
    <div
      className="werk-widget-clock"
      style={props.color ? "color:" + props.color : ""}
    >
      <span className={props.narrow ? "werk-clock-small" : "werk-clock-time"}>
        {current.time}
      </span>
      <span className="werk-widget-date">{current.date}</span>
    </div>
  );
}

function Calendar(props: { seconds: number }) {
  const current = snapshot(props.seconds);
  return (
    <div className="werk-widget-calendar">
      <span className="werk-widget-date">{current.month}</span>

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
  clockColor: string;
}) {
  const id = props.tool.id;
  const photos = id === "gallery" && props.previews.length > 0;
  const preview = id === "clock" || id === "calendar" || photos;
  return (
    <ButtonBase
      id={"werk-widget-" + id}
      key={props.key}
      className={
        preview
          ? "werk-card werk-widget mui-card"
          : "werk-card werk-widget werk-shortcut mui-card"
      }
      style={"width:" + props.width + "px"}
      aria-label={props.tool.name}
      name={props.tool.name}
      onClick={() => props.open(id)}
    >
      <Box className="werk-widget-header">
        <img src={props.tool.artwork} alt="" className="werk-widget-image" />
        <Typography component="span" className="werk-widget-title">
          {props.tool.name}
        </Typography>
      </Box>
      {id === "clock" ? (
        <Clock
          color={props.clockColor}
          seconds={props.seconds}
          narrow={props.width < 180}
        />
      ) : id === "calendar" ? (
        <Calendar seconds={props.seconds} />
      ) : photos ? (
        <Photos images={props.previews} />
      ) : null}
    </ButtonBase>
  );
}
