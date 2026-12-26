// Run from the disposable legacy directory in tests/repeat-upgrade.sh.
import { env, exit } from "ziran/process/process";
import { readProfiles, readSettings } from "../apps/pass/store";
import { hostData } from "../host/data";

if (env("WERK_DATA") !== env("HOME") + "/werk-test") exit(1);
const host = hostData(["pass"]);
for (let frame = 0; frame < 32 && host.migration() === "pending"; frame++) {
  host.frame();
}
if (host.migration() !== "done") throw new Error("Pass migration did not finish");
const rows = readProfiles(host.pass)?.profiles;
if (!rows || rows.length !== 2 || rows[0].site !== "example.com" ||
    rows[0].options.length !== 24 || rows[1].login !== "bob" ||
    rows[1].options.counter !== "2") throw new Error("Unexpected Pass profiles");
const settings = readSettings(host.pass);
if (!settings || settings.options.length !== 24) throw new Error("Unexpected Pass settings");
