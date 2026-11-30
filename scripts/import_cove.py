#!/usr/bin/env python3
"""Import Cove's reviewed research snapshot as native, allocation-free tables.

Export first from the canonical Cove checkout:
  dashboard/node_modules/.bin/rolldown dashboard/src/data/projects.ts \
      --platform node --format esm --file /tmp/werk-cove-projects.mjs
  node --input-type=module -e \
      "import {projects} from '/tmp/werk-cove-projects.mjs'; import {writeFileSync} from 'node:fs'; writeFileSync('/tmp/werk-cove-projects.json', JSON.stringify(projects))"
Then run this script with that JSON and Cove's source revision.
"""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("snapshot", type=Path)
parser.add_argument("--revision", required=True)
args = parser.parse_args()
raw = args.snapshot.read_bytes()
projects = json.loads(raw)
rows, contracts, catalog = [], [], []


def row(title="", body="", kind=1, target=-1, score=-1, link=""):
    rows.append(dict(kind=kind, title=title, body=body, target=target, score=score, link=link))


def section(title):
    row(title=title, kind=0)


def point(p, where=""):
    row(p["title"], " · ".join(filter(None, (p["severity"].upper(), p["verification"], where))))
    for title, key in (("Who", "actor"), ("Power", "capability"), ("User impact", "impact"), ("Safeguards", "mitigation")):
        row(title, p[key])


speed_labels = {"immediate": "Exits blockable now", "timelocked": "Exit block is timelocked",
                "none-documented": "No exit block path documented", "unverified": "Exit path unverified"}
for p in projects:
    start = len(rows)
    row("Verified as of", p["verifiedAsOf"])
    row(body=p["description"])
    for label, key in (("Website", "website"), ("Documentation", "docsUrl"), ("Audits", "auditsUrl")):
        row(label, p[key], kind=2, link=p[key])
    section("Priority axes")
    for label, prefix in (("Custody & survivability", "custody"), ("Privacy", "privacy"), ("Cost to trade", "cost"),
                          ("Decentralization of control", "control"), ("User exit resilience", "exit")):
        row(label, p[prefix + "Summary"], kind=4, score=p[prefix + "Score"])
    section(speed_labels[p["exitBlock"]["speed"]])
    row(p["exitBlock"]["who"], p["exitBlock"]["note"])
    section(f"Smart contracts ({len(p['contracts'])})")
    contract_start = len(contracts)
    # Reserve indices before appending the contract detail documents.
    for c in p["contracts"]:
        index = len(contracts)
        contracts.append((c, p["name"]))
        row(c["name"], c["kind"] + " · " + c["chain"], kind=3, target=index, score=c["overallScore"])
    if p.get("environmentNote"):
        row("Environment", p["environmentNote"])
    section("Centralization points — ranked")
    all_points = [(x, c["name"]) for c in p["contracts"] for x in c["points"]]
    all_points += [(x, "Off-chain system") for x in p["systemPoints"]]
    severity = ("critical", "high", "medium", "low", "info")
    all_points.sort(key=lambda x: severity.index(x[0]["severity"]))
    for x, where in all_points:
        point(x, where)
    for f in p.get("feeModels", []):
        section(f["name"])
        row("Who", f["who"])
        row("Fees", f["fees"])
        for note in f["notes"]:
            row(body=note)
    section("Audits and methodology")
    row("Audits", p["auditNote"])
    row("Methodology", p["methodology"])
    counts = Counter(x["severity"] for x, _ in all_points)
    summary = " · ".join(f"{counts[s]} {s}" for s in severity[:3] if counts[s])
    catalog.append(dict(id=p["id"], name=p["name"], category=p["category"], tagline=p["tagline"],
                        groups="|" + "|".join([p["group"], *p.get("alsoGroups", [])]) + "|",
                        custody=p["custodyScore"], privacy=p["privacyScore"], cost=p["costScore"],
                        summary=summary, start=start, count=len(rows)-start,
                        contract_start=contract_start, contract_count=len(p["contracts"])))

details = []
for c, project in contracts:
    start = len(rows)
    row(project, c["kind"] + " · " + c["chain"])
    row("Address", c["address"], kind=5)
    row("Explorer", c["explorerUrl"], kind=2, link=c["explorerUrl"])
    row(body=c["role"])
    if c["external"]:
        row("External dependency", "This contract was not deployed by the project.")
    row("Overall decentralization", kind=4, score=c["overallScore"])
    section("Category breakdown")
    for category in c["categories"]:
        row(category["label"], category["note"], kind=4, score=category["score"])
    monitor = c.get("monitor", {})
    if monitor:
        section("Change watch — manual" if monitor["method"] == "custom" else "Live change watch")
        row(body=monitor["note"])
        if monitor["method"] == "eip1967":
            row("Baseline implementation", monitor.get("baselineImpl", "No EIP-1967 implementation recorded"))
            row("Baseline admin slot", monitor.get("baselineAdmin", "Empty / UUPS"))
        if monitor["method"] == "code":
            row("Baseline deployed code", str(monitor.get("codeBytes", "Not recorded")) + " bytes")
        if monitor["method"] != "custom":
            row("Check on-chain now", kind=6)
    for title, key in (("Privileged powers", "powers"), ("What users can do themselves", "userFunctions")):
        section(title)
        for text in c[key]:
            row(body=text)
    section("Centralization points on this contract")
    for p in c["points"]:
        point(p)
    if not c["points"]:
        row(body="No significant centralization points identified.")
    section("Safeguards")
    for text in c["safeguards"]:
        row(body=text)
    details.append(dict(name=c["name"], address=c["address"].split(" ")[0], start=start, count=len(rows)-start,
                        method=monitor.get("method", ""), rpc=monitor.get("rpcUrl", ""),
                        baseline_impl=monitor.get("baselineImpl", ""), baseline_admin=monitor.get("baselineAdmin", ""),
                        code_bytes=monitor.get("codeBytes", -1)))


def value(v):
    return json.dumps(v, ensure_ascii=False) if isinstance(v, str) else str(v)


def table(name, kind, records, chunks=False):
    fields = [(key, "string" if isinstance(v, str) else "s32") for key, v in records[0].items()]
    result = [f"{kind} :: struct {{"]
    result += [f"    {key}: {type_}" for key, type_ in fields]
    if chunks:
        # Keep every native initializer's stack use bounded as research grows.
        # A single large aggregate literal materializes large temporaries.
        result += ["}", "", f"{name}: [{len(records)}]{kind};", "", "InitRows :: () {"]
        for at in range(0, len(records), 32):
            result.append(f"    InitRows{at}()")
        result += ["}", ""]
        for start in range(0, len(records), 32):
            batch = records[start:start + 32]
            result += [f"InitRows{start} :: () {{", f"    values: [{len(batch)}]{kind} = .["]
            for record in batch:
                result.append("        .{")
                result.extend(f"            .{key} = {value(v)}," for key, v in record.items())
                result.append("        },")
            result += ["    ];", f"    for at: 0..{len(batch)-1} {{ {name}[{start} + at] = values[at] }}", "}", ""]
        return "\n".join(result)
    result += ["}", "", f"{name}: [{len(records)}]{kind} = .["]
    for record in records:
        result.append("    .{")
        result.extend(f"        .{key} = {value(v)}," for key, v in record.items())
        result.append("    },")
    result += ["];", ""]
    return "\n".join(result)


output = Path(__file__).resolve().parents[1] / "apps/cove/cove_data.zi"
output.parent.mkdir(parents=True, exist_ok=True)
header = (f"// Generated by scripts/import_cove.py from cove/dashboard at {args.revision}.\n"
          f"// Research snapshot SHA-256: {hashlib.sha256(raw).hexdigest()}\n"
          "// Research text and scores are preserved from Cove; this is not a live audit.\n\n"
          f"PROJECT_COUNT :: {len(catalog)};\nCONTRACT_COUNT :: {len(details)};\nROW_COUNT :: {len(rows)};\n\n")
output.write_text(header + table("projects", "CoveProject", catalog) +
                  table("contracts", "CoveContract", details) + table("rows", "CoveRow", rows, chunks=True))
print(f"Imported {len(catalog)} projects, {len(details)} contracts, {len(rows)} document rows")
