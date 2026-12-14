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
  artwork: Resource;
}

export const homeTools: HomeTool[] = [
  { id: "pass", name: "Pass", artwork: pass },
  { id: "auth", name: "Auth", artwork: auth },
  {
    id: "calculator",
    name: "Calculator",
    artwork: calculator
  },
  { id: "clock", name: "Clock", artwork: clock },
  { id: "calendar", name: "Calendar", artwork: calendar },
  { id: "gallery", name: "Gallery", artwork: gallery },
  {
    id: "workbook",
    name: "Workbook",
    artwork: workbook
  },
  {
    id: "taskmgr",
    name: "Task Manager",
    artwork: taskmgr
  }
];
