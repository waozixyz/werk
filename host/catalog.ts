import type { Resource } from "ziran";
import pass from "../assets/tools/pass.webp";
import calculator from "../assets/tools/calculator.webp";
import clock from "../assets/tools/clock.webp";
import calendar from "../assets/tools/calendar.png";
import gallery from "../assets/tools/gallery.webp";
import auth from "../assets/tools/auth.webp";
import workbook from "../assets/tools/workbook.webp";
import taskmgr from "../assets/tools/taskmgr.png";

export interface HomeTool {
  id: string;
  name: string;
  detail: string;
  artwork: Resource;
}

export const homeTools: HomeTool[] = [
  { id: "pass", name: "Pass", detail: "Generate a password", artwork: pass },
  { id: "auth", name: "Auth", detail: "Open one-time codes", artwork: auth },
  {
    id: "calculator",
    name: "Calculator",
    detail: "Start a calculation",
    artwork: calculator
  },
  { id: "clock", name: "Clock", detail: "Time and timers", artwork: clock },
  { id: "calendar", name: "Calendar", detail: "Open your calendar", artwork: calendar },
  { id: "gallery", name: "Gallery", detail: "Choose a photo folder", artwork: gallery },
  {
    id: "workbook",
    name: "Workbook",
    detail: "Open your workbooks",
    artwork: workbook
  },
  {
    id: "taskmgr",
    name: "Task Manager",
    detail: "Manage running apps",
    artwork: taskmgr
  }
];
