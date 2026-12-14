import { createWorkbook, openWorkbook } from "ziran/gnumeric/workbook";
import { workbookSession } from "./workbook";
import type { StartDocumentSession } from "./workspace";

export const nativeWorkbook: StartDocumentSession = (grant) =>
  workbookSession(
    { open: openWorkbook, create: createWorkbook, privateName: "workbook.gnumeric" },
    grant
  );
