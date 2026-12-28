// Run independently of the upgrade scenario, with a fresh temporary directory.
import { print } from "ziran";
import { atomicWrite, env, readRegular } from "ziran/process/process";
import { openDocument, saveDocument } from "../host/workbook-storage";
import { connectGuest } from "../../../kryon/workbook/tests/candidate/guest";
import { dataTree } from "../host/data";
import { workbookSession } from "../host/workbook";
import { cachedTree } from "./workbook-candidate/build/fixtures";

const folder = env("WERK_TEST_DIR");
if (!folder) throw new Error("Missing private test directory");
dataTree.desktopDirectory = "werk-tree-test";
dataTree.desktopOverride = "WERK_TEST_DIR";
const session = workbookSession("document.gnumeric");
const guest = connectGuest(session.broker);
const draft = guest.open()?.document;
if (!draft || !draft.setCell(0, 0, 0, "pending")) throw new Error("Missing guest draft");
const source = folder + "/hierarchy.xlsx";
atomicWrite(source, cachedTree);
const book = openDocument(source);
if (!book) throw new Error("Could not open synthetic chart");
const plot = book.chart(0, 0)?.plots[0];
if (plot?.kind !== "sunburst" || plot.series[0].labels.join("|") !== "East|001||A,B|West|C")
  throw new Error("Cached category order");
if (saveDocument(book, source)) throw new Error("Lossy overwrite allowed");
for (const name of [source, "tree.ods", "tree.gnumeric"]) {
  if (book.fileBytes(name)) throw new Error("Unsafe export " + name);
}
book.free();
if (session.importDocument(source) || session.hasNext() || draft.cellText(0, 0, 0) !== "pending")
  throw new Error("Refused chart import disturbed the guest draft");
session.close();
const after = readRegular(source, cachedTree.length);
if (!after || after.length !== cachedTree.length) throw new Error("Source size changed");
for (let i = 0; i < after.length; i++) {
  if (after[i] !== cachedTree[i]) throw new Error("Source bytes changed");
}
print("Cached hierarchy, export guards, guest draft and source protection passed");
