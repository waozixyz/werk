import "./host/web.css";
import { launchWerkzeug } from "./host/launch";
import {
  browserWorkbook,
  saveBrowserWorkbook
} from "../../kryon/workbook/src/browser-view";

const { Workspace, close, title } = launchWerkzeug({
  workbook: { view: () => browserWorkbook(true), save: saveBrowserWorkbook }
});

export default (
  <window title={title()} w={860} h={720} onCloseRequest={close}>
    <Workspace />
  </window>
);
