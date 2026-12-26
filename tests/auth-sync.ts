// Native, offline. Mesh performs login, registration and signed requests.
// The transport below only returns fixture responses and never opens a socket.
import { print, randomId } from "ziran";
import { decodeHex } from "ziran/bytes/hex";
import { createKeys } from "ziran/mesh/keys";
import { startLogin } from "ziran/mesh/login";
import type { LoginOptions, Transport } from "ziran/mesh/login";
import { startRecords } from "ziran/mesh/records";
import { startSync } from "ziran/mesh/sync";
import type { SyncOptions } from "ziran/mesh/sync";
import { exit, writeError } from "ziran/process/process";
import type { RemovableDocuments } from "ziran/storage/client";
import { accountStorage, meshDeviceFile } from "../host/account-storage";
import { authSelection, authSync, startAuthSyncNow } from "../host/auth-sync";
import { authSyncRecords } from "../host/auth-sync-records";
import { accountKeys } from "../host/legacy-identity";
import { isLocalSeal } from "../host/local-seal";
import { protectedRecords, recordStore } from "../host/record-store";
import { changeRecord } from "../host/record-table";

function check(ok: boolean, label: string) {
  if (!ok) {
    writeError("Auth sync failed: " + label + "\n");
    exit(1);
  }
}

function documents(): RemovableDocuments {
  const files: Record<string, string> = {};
  const done = { done: () => true, failed: () => false, conflict: () => false };
  return {
    ready: () => true, failed: () => false,
    read: (name) => ({ ok: true, missing: files[name] === undefined, text: files[name] ?? "" }),
    writeIf: (name, text, expected) => {
      if (expected.missing ? files[name] !== undefined : expected.text !== files[name]) {
        return { done: () => false, failed: () => false, conflict: () => true };
      }
      files[name] = text;
      return done;
    },
    write: () => undefined, remove: () => undefined, removeIf: () => undefined
  };
}

function run(): number {
  const generated = createKeys(accountKeys);
  if (!generated.ok) return 1;
  const keys = generated.keys;
  const owner = keys.accountId;
  const vault = randomId() + randomId();
  const codec = authSyncRecords(owner, vault);
  const incoming = codec?.prepare([
    { id: "remote", dirty: true, updated: "21", deleted: false, value: "other device" }
  ], 1);
  if (!incoming) return 1;
  const recovered = codec?.prepare([
    { id: "restored", dirty: true, updated: "22", deleted: false, value: "previously skipped" }
  ], 1);
  const unavailable = authSyncRecords(owner, randomId() + randomId())?.prepare([
    { id: "removed", dirty: true, updated: "8", deleted: false, value: "another vault" }
  ], 1);
  if (!recovered || !unavailable) return 1;
  const bytes = decodeHex(randomId() + randomId());
  const key = { get: () => bytes, platform: () => "linux", retry: () => {}, state: () => "ready" };
  const raw = documents();
  const account = accountStorage(raw, key);
  const records = documents();
  const store = recordStore(records, "auth.txt", protectedRecords("records/auth", key.get));
  const legacy = {
    owner, seed: randomId() + randomId(), client: "werkzeug-" + randomId().slice(0, 24),
    server: "https://waozi.xyz", paused: false
  };
  function save(value: unknown) {
    check(account.write(meshDeviceFile, JSON.stringify(value))?.done() === true, "device write");
  }
  function edit(value: string) {
    const snapshot = store.snapshot();
    check(snapshot !== undefined && changeRecord(snapshot.rows, "local", value, false, "10", false) &&
      store.write(snapshot)?.done() === true, "local edit");
  }
  edit("first");
  let time = 1700000000;
  let enabled = false;
  let calls = 0;
  let cancelled = 0;
  let response = "";
  let mode = "invalid";
  const requests: string[] = [];
  const devices: string[] = [];
  const transport: Transport = {
    start: (request) => {
      calls++;
      check(request.url.startsWith(legacy.server + "/api/v1/"), "origin");
      if (request.url.includes("challenge?")) response = JSON.stringify({ nonce: vault });
      else if (request.url.endsWith("/login")) response = '{"auth_token":"fixture"}';
      else if (request.url.endsWith("/devices")) {
        devices.push((JSON.parse(request.body) as { device_key_id: string }).device_key_id);
        response = "{}";
      } else {
        check(request.url.endsWith("/sync") && !request.body.includes("first") &&
          !request.body.includes(vault), "sealed request");
        requests.push(request.body);
        const scanning = request.body.includes('"since_server_version":0');
        const recovery = mode === "missing" || mode === "restored";
        const uploadPages = mode === "upload-pages" && !scanning;
        const more = ((mode === "page" || recovery) && scanning || uploadPages) &&
          !request.body.includes("record_cursor");
        const pageRows = more ? (recovery ? recovered.records : incoming.records) :
          mode === "missing" || uploadPages ? unavailable.records : [];
        response = mode === "invalid" ? '{"server_version":1}' : JSON.stringify({
          protocol_version: 6, encrypted_records_only: true, server_version: 2,
          changes_complete: !more, changes: { encrypted_records: pageRows },
          record_cursor: more ? { version: uploadPages ? 2 : 1, collection: "private.werkzeug.v1.auth", id: recovery ? "restored" : "remote" } : null
        });
      }
      return { state: "started", id: calls };
    },
    poll: () => ({ state: "done", status: 200, body: response, headers: [], etag: "" }),
    cancel: () => { cancelled++; return { state: "cancelled" }; }
  };
  const network = {
    now: () => time,
    login: (options: LoginOptions) => startLogin(options, transport),
    sync: (options: SyncOptions) => startSync(options, null, startRecords, transport)
  };
  let temporary: boolean | undefined = false;
  let locked = false;
  let context = JSON.stringify({ werkzeug_vault: vault });
  const session = {
    owner, current: () => enabled,
    store: {
      temporary: () => temporary,
      read: () => ({ ok: true as const, keys: locked ? undefined : keys, context })
    }
  };
  let managing = false;
  const signedIn = () => managing ? "" : owner;
  function start() {
    return authSync(account, records, key, () => authSelection(session, signedIn, account), network);
  }
  let poll = start();
  function advance() {
    time += 3;
    poll();
  }
  function frames() {
    for (let i = 0; i < 12; i++) poll();
  }
  save(legacy);
  advance();
  enabled = true;
  temporary = true;
  advance();
  temporary = undefined;
  advance();
  temporary = false;
  locked = true;
  advance();
  locked = false;
  check(!authSelection(session, () => "", account), "signed out");
  const selected = authSelection(session, () => owner, account);
  context = "{}";
  check(selected !== undefined && !selected.current(), "vault context invalidates a round");
  advance();
  context = JSON.stringify({ werkzeug_vault: vault });
  check(calls === 0 && account.read(meshDeviceFile).text === JSON.stringify(legacy),
    "temporary, locked or missing vault never provisions a device");
  save({ ...legacy, paused: true });
  advance();
  save({ ...legacy, owner: vault });
  advance();
  check(calls === 0, "inactive, paused and foreign accounts");
  save(legacy);
  advance();
  poll();
  const saved = account.read(meshDeviceFile).text;
  check(isLocalSeal(raw.read(meshDeviceFile).text) && saved.includes(legacy.seed) &&
    saved.includes(legacy.client) && saved.includes("sync_device_mldsa44_private_key"), "sealed device");
  advance();
  enabled = false;
  poll();
  check(cancelled === 1, "account switch cancels login");
  enabled = true;
  advance();
  frames();
  check(requests.length === 1 && requests[0].includes('"encrypted_records":[]') && store.snapshot()?.rows[0].dirty === true &&
    account.read(meshDeviceFile).text === saved, "invalid response cannot acknowledge or checkpoint");
  mode = "page";
  poll = start();
  advance();
  for (let i = 0; i < 10 && requests.length < 2; i++) poll();
  check(requests.length === 2 && devices.length === 2 && devices[0].length === 64 &&
    devices[0] === devices[1], "reopened device identity");
  const write = records.writeIf;
  let raced = false;
  records.writeIf = (name, text, version) => {
    records.writeIf = write;
    raced = true;
    edit("newer");
    return write(name, text, version);
  };
  frames();
  const merged = store.snapshot();
  check(raced && merged !== undefined && merged.rows.length === 2 && !merged.rows[0].dirty &&
    merged.rows[0].value === "newer" && merged.rows[1].value === "other device", "CAS retry");
  check(requests.length === 4 && requests[1].includes('"encrypted_records":[]') && requests[2].includes('"encrypted_records":[]') &&
    requests[2].includes("record_cursor"), "download-only continuation");
  mode = "done";
  advance();
  frames();
  check(requests.length === 4 && requests[3].includes('"since_server_version":2') &&
    store.snapshot()?.rows[0].dirty === false, "retry queued edit after complete page");
  edit("during management");
  advance();
  for (let i = 0; i < 10 && requests.length < 5; i++) poll();
  const running = authSelection(session, signedIn, account);
  check(requests.length === 5 && running !== undefined && running.current(), "active before management");
  managing = true;
  poll();
  const suspended = calls;
  advance();
  check(running !== undefined && !running.current() && cancelled === 2 && calls === suspended &&
    store.snapshot()?.rows[0].dirty === true, "profile management cancels sync and preserves the queue");
  managing = false;
  advance();
  frames();
  check(requests.length === 7 && store.snapshot()?.rows[0].dirty === false, "resume after management");
  const origin = "account-origin." + owner + ".json";
  function setOrigin(text: string) {
    check(raw.writeIf(origin, text, raw.read(origin))?.done() === true, "save origin");
  }
  const migrated = authSelection(session, signedIn, account);
  setOrigin('{"version":1,"created":false,"localOnly":true}');
  check(migrated !== undefined && !migrated.current() && !authSelection(session, signedIn, account),
    "local-only metadata invalidates a migrated selection");
  for (const text of ["{", "{}", '{"version":2,"created":true}',
    '{"version":1,"created":0}', '{"version":1,"created":false,"localOnly":false}']) {
    setOrigin(text);
    check(!authSelection(session, signedIn, account), "invalid origin");
  }
  const unreadable = {
    ready: account.ready, failed: account.failed,
    read: () => ({ ok: false, missing: true, text: "" })
  };
  check(!authSelection(session, signedIn, unreadable), "unreadable origin");
  for (const created of [true, false]) {
    setOrigin(JSON.stringify({ version: 1, created }));
    check(authSelection(session, signedIn, account) !== undefined, "network account origin");
  }
  // Start from the original device checkpoint. Hold its next write open and
  // add a local edit after the last upload has already been acknowledged.
  save(JSON.parse(saved));
  const foreground = authSelection(session, signedIn, account);
  if (!foreground) return 1;
  const begin = () => startAuthSyncNow(account, records, key, foreground, saved, network);
  const interrupted = begin();
  check(interrupted.poll() === "pending", "immediate foreground start");
  managing = true;
  check(interrupted.poll() === "cancel" && interrupted.poll() === "cancel", "selection cancelled");
  managing = false;
  const originalWrite = raw.writeIf;
  let held = false;
  let release = false;
  let fail = true;
  raw.writeIf = (name, text, expected) => {
    held = true;
    return {
      done: () => release && originalWrite(name, text, expected)?.done() === true,
      failed: () => fail, conflict: () => false
    };
  };
  function drive(operation: ReturnType<typeof startAuthSyncNow>): string {
    let status = "pending";
    for (let i = 0; i < 30 && status === "pending"; i++) status = operation.poll();
    return status;
  }
  check(drive(begin()) === "save-error" && account.read(meshDeviceFile).text === saved,
    "failed checkpoint cannot succeed");
  fail = false;
  held = false;
  const many = store.snapshot();
  if (!many) return 1;
  for (let i = 0; i < 101; i++) changeRecord(many.rows, "batch" + i, "item", false, "30", false);
  check(store.write(many)?.done() === true, "seed multiple upload batches");
  const beforeRun = requests.length;
  const operation = begin();
  check(drive(operation) === "pending" && held && requests.length === beforeRun + 2,
    "wait for durable checkpoint");
  edit("late");
  release = true;
  check(drive(operation) === "done" && requests.length === beforeRun + 4 &&
    !store.snapshot()?.rows.some((row) => row.dirty), "drain remaining batch and late edit");
  save(JSON.parse(saved));
  release = false;
  held = false;
  const last = begin();
  const cleanStart = requests.length;
  check(drive(last) === "pending" && held && !store.snapshot()?.rows.some((row) => row.dirty),
    "even a clean download waits for its checkpoint");
  edit("during checkpoint");
  release = true;
  check(drive(last) === "done" && requests.length === cleanStart + 3 &&
    store.snapshot()?.rows[0].dirty === false, "recheck the clean queue after checkpoint");
  raw.writeIf = originalWrite;
  const checkpoint = account.read(meshDeviceFile).text;
  const resume = () => startAuthSyncNow(account, records, key, foreground, checkpoint, network);
  const drafts = store.snapshot();
  if (!drafts) return 1;
  check(changeRecord(drafts.rows, "removed", "old", false, "8", false) &&
    changeRecord(drafts.rows, "removed", "", true, "9", false) &&
    changeRecord(drafts.rows, "draft", "keep", false, "10", false) && store.write(drafts)?.done() === true,
    "queue deletion and draft");
  const sealed = records.read("auth.txt").text;
  const startRecovery = requests.length;
  mode = "missing";
  const partial = resume();
  for (let i = 0; i < 20 && requests.length < startRecovery + 2; i++) partial.poll();
  partial.cancel();
  check(partial.poll() === "cancel" && records.read("auth.txt").text === sealed &&
    account.read(meshDeviceFile).text === checkpoint, "interrupted page leaves both files intact");
  check(drive(resume()) === "error" && requests.length === startRecovery + 4 &&
    records.read("auth.txt").text === sealed && account.read(meshDeviceFile).text === checkpoint,
    "missing key on last page blocks the entire scan");
  mode = "restored";
  check(drive(resume()) === "done" && requests.length === startRecovery + 7 &&
    store.snapshot()?.rows.some((row) => row.id === "restored" && row.value === "previously skipped") === true,
    "recover skipped record behind an existing checkpoint");
  for (let i = startRecovery; i < startRecovery + 6; i++) {
    check(requests[i].includes('"since_server_version":0') && requests[i].includes('"encrypted_records":[]'),
      "every recovery page is download only");
  }
  const sent = JSON.parse(requests[startRecovery + 6]) as { encrypted_records: unknown[] };
  const opened = codec?.prepare([], 0)?.merge([], sent.encrypted_records);
  check(opened !== undefined && opened.rows.length === 2 && opened.rows[0].deleted &&
    opened.rows[1].value === "keep", "send queued deletion and draft only after recovery");
  edit("unacknowledged");
  mode = "upload-pages";
  const uploadStart = requests.length;
  check(drive(resume()) === "error" && requests.length === uploadStart + 3 &&
    requests[uploadStart + 2].includes('"encrypted_records":[]') && store.snapshot()?.rows[0].dirty === true &&
    account.read(meshDeviceFile).text === checkpoint, "failed upload continuation cannot acknowledge a draft");
  const malformed = JSON.parse(saved) as { auth_sync: { device: unknown } };
  malformed.auth_sync.device = {};
  save(malformed);
  const before = raw.read(meshDeviceFile).text;
  const count = calls;
  poll = start();
  advance();
  advance();
  check(calls === count && raw.read(meshDeviceFile).text === before, "malformed identity retained");
  print("PASS offline Auth Mesh login, signed pages, sealed device reuse, gating, cancellation, CAS and retry");
  return 0;
}
exit(run());
