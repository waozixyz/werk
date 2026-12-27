import { workbookSession } from "./workbook";
import type { StartDocumentSession } from "./workspace";

export const nativeWorkbook: StartDocumentSession = () => workbookSession("workbook.gnumeric");
