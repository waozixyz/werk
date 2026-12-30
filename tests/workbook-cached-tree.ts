// Run independently of the upgrade scenario, with a fresh temporary directory.
import { print } from "ziran";
import { atomicWrite, env, readRegular } from "ziran/process/process";
import { openDocument, saveDocument } from "../host/workbook-storage";
import { connectGuest } from "../../../kryon/workbook/tests/candidate/guest";
import { dataTree } from "../host/data";
import { workbookSession } from "../host/workbook";
import { cachedTree, liveTree, unevenTree, clearMap, noMap, regionMap } from "./workbook-candidate/build/fixtures";

const folder = env("WERK_TEST_DIR");
if (!folder) throw new Error("Missing private test directory");
dataTree.desktopDirectory = "werk-tree-test";
dataTree.desktopOverride = "WERK_TEST_DIR";
const session = workbookSession("document.gnumeric");
const guest = connectGuest(session.broker);
const draft = guest.open()?.document;
if (!draft || !draft.setCell(0, 0, 0, "pending")) throw new Error("Missing guest draft");
for (const input of [cachedTree, liveTree, unevenTree, clearMap, regionMap, noMap]) {
  const source = folder + "/chart.xlsx";
  atomicWrite(source, input);
  const book = openDocument(source);
  if (!book) throw new Error("Could not open synthetic chart");
  if (!book.setCell(0, 1, 1, "Edited") || !book.setCell(0, 1, 2, "Child"))
    throw new Error("Cannot edit chart source");
  const plot = book.chart(0, 0)?.plots[0];
  if (input === noMap) {
    if (plot || !book.importOmissions().includes("chart")) throw new Error("Missing map geometry");
  } else if (input === clearMap || input === regionMap) {
    if (plot?.kind !== "regionMap" || !plot.geography?.includes("p\told\tM0 0L100000 0"))
      throw new Error("Missing cached boundary");
  } else if (input === liveTree) {
    const labels = plot?.series[0].labels;
    if (labels?.length !== 6 || labels[2] !== "Edited" || labels[3] !== "Child")
      throw new Error("Live hierarchy did not refresh");
  } else if (input === unevenTree) {
    if (plot?.series[0].labels.length || !book.importOmissions().includes("chart"))
      throw new Error("Uneven hierarchy yielded partial labels or lost its warning");
  } else if (plot?.kind !== "sunburst" || plot.series[0].labels.join("|") !== "East|001||A,B|West|C")
    throw new Error("Cached category order");
  if (saveDocument(book, source)) throw new Error("Lossy overwrite allowed");
  for (const name of [source, "tree.ods", "tree.gnumeric"]) {
    if (book.fileBytes(name)) throw new Error("Unsafe export " + name);
  }
  if (book.cellValue(0, 1, 1) !== "Edited") throw new Error("Export discarded source edits");
  book.free();
  if (session.importDocument(source) || session.hasNext() || draft.cellText(0, 0, 0) !== "pending")
    throw new Error("Refused chart import disturbed the guest draft");
  const after = readRegular(source, input.length);
  if (!after || after.length !== input.length) throw new Error("Source size changed");
  for (let i = 0; i < after.length; i++) {
    if (after[i] !== input[i]) throw new Error("Source bytes changed");
  }
}
session.close();
print("Hierarchy, maps, export guards, guest draft and source protection passed");
