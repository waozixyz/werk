import { workbookSession } from "./workbook";
import type { StartDocumentSession } from "./workspace";

// Leave both earlier Android formats in place, including after a successful edit.
export const androidWorkbook: StartDocumentSession = () => workbookSession("document.gnumeric");
