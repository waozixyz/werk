// Run independently of the upgrade scenario, with a fresh temporary directory.
import { print } from "ziran";
import { atomicWrite, env, readRegular } from "ziran/process/process";
import { openDocument, saveDocument } from "../../host/workbook-storage";
import { cachedTree } from "./build/fixtures";

const folder = env("WERK_TEST_DIR");
if (!folder) throw new Error("Missing private test directory");
const source = folder + "/hierarchy.xlsx";
atomicWrite(source, cachedTree);
const book = openDocument(source);
if (!book) throw new Error("Could not open synthetic chart");
const plot = book.chart(0, 0)?.plots[0];
if (plot?.kind !== "sunburst" || plot.series[0].labels.join("|") !== "East|001||A,B|West|C")
  throw new Error("Cached category order");
if (saveDocument(book, source)) throw new Error("Lossy overwrite allowed");
book.free();
const after = readRegular(source, cachedTree.length);
if (!after || after.length !== cachedTree.length) throw new Error("Source size changed");
for (let i = 0; i < after.length; i++) {
  if (after[i] !== cachedTree[i]) throw new Error("Source bytes changed");
}
print("Cached hierarchy and source protection passed");
