import { parseJson, randomId } from "ziran";
import { isHex } from "ziran/bytes/hex";
import { sha256 } from "ziran/crypto/sha256";
import { isObject } from "ziran/json/json";
import { createDevice, readDeviceSettings, writeDeviceSettings } from "ziran/mesh/device";
import type { DeviceIdentity } from "ziran/mesh/device";
import { accountSigner } from "ziran/mesh/keys";
import type { AccountKeys } from "ziran/mesh/keys";
import { login } from "ziran/mesh/http";
import type { BoundSession } from "ziran/mesh/login";
import { nodeOrigin } from "ziran/mesh/origin";
import type { RegistrationHint } from "ziran/mesh/records";
import { sessionValid } from "ziran/mesh/session";
import { acceptSyncResponse, buildSyncPageRequest } from "ziran/mesh/sync";
import type { SyncPageState } from "ziran/mesh/sync";
import { sync } from "ziran/mesh/sync-http";
import type { DocumentWrite, ReadableDocuments, RemovableDocuments } from "ziran/storage/client";
import { now } from "ziran/time/time";
import { meshDeviceFile } from "./account-storage";
import { authSyncRecords } from "./auth-sync-records";
import { accountKeys } from "./legacy-identity";
import type { LocalKey } from "./local-key";
import { protectedRecords, recordStore } from "./record-store";
import type { RecordRow } from "./record-table";

interface Selection {
  keys: AccountKeys;
  context: string;
  current: () => boolean;
}

interface AccountSession {
  owner: string;
  current: () => boolean;
  store: {
    temporary: (owner: string) => boolean | undefined;
    read: () => { ok: false } | { ok: true; keys: AccountKeys | undefined; context: string };
  };
}

// A PIN-locked selection still has an owner. Only an unlocked, signed-in
// account with the original recovery context may continue a transaction.
export function authSelection(
  session: AccountSession | undefined,
  signedIn: () => string,
  account: ReadableDocuments
): Selection | undefined {
  if (!session || !session.owner) return undefined;
  const { store, owner, current } = session;
  function selection() {
    if (!current() || signedIn() !== owner || store.temporary(owner) !== false) return undefined;
    // Migrated accounts predate Entity's origin document. If present it must
    // identify a network account, including while a request is in flight.
    const origin = account.read("account-origin." + owner + ".json");
    if (!origin.ok) return undefined;
    if (!origin.missing) {
      const value = parseJson(origin.text).value;
      if (!isObject(value) || value.version !== 1 || typeof value.created !== "boolean" ||
          value.localOnly !== undefined) return undefined;
    }
    const read = store.read();
    return read.ok && read.keys?.accountId === owner ? read : undefined;
  }
  const initial = selection();
  if (!initial?.keys) return undefined;
  return {
    keys: initial.keys,
    context: initial.context,
    current: () => selection()?.context === initial.context
  };
}

const http = { login, sync, now };
export type AuthNetwork = typeof http;
const limit = 100;

// One page at a time: the records write may settle on a later frame. Only
// checkpoint a complete download after all its rows have reached disk. A
// restart during pagination safely replays from the last complete version.
function syncEngine(
  account: RemovableDocuments,
  records: RemovableDocuments,
  key: LocalKey,
  select: () => Selection | undefined,
  network = http
) {
  const store = recordStore(records, "auth.txt", protectedRecords("records/auth", key.get));
  let due = network.now() + 2;
  let refresh = 0;
  let active: ReturnType<typeof round>;
  let write: DocumentWrite | undefined;
  let cached: { scope: string; session: BoundSession; registered?: RegistrationHint } | undefined;

  let written = "";
  function saveSettings(next: string, text: string) {
    written = next;
    write = account.writeIf(meshDeviceFile, written, { text });
  }

  function round(selected: Selection, text: string) {
    const settings = parseJson(text).value;
    const context = parseJson(selected.context).value;
    const owner = selected.keys.accountId;
    if (!isObject(settings) || settings.owner !== owner || settings.paused !== false ||
        typeof settings.seed !== "string" || !isHex(settings.seed, 64) ||
        typeof settings.server !== "string" || !settings.server || nodeOrigin(settings.server) !== settings.server ||
        typeof settings.client !== "string" || !settings.client || settings.client.length >= 40 ||
        !isObject(context) || typeof context.werkzeug_vault !== "string") return undefined;
    const codec = authSyncRecords(owner, context.werkzeug_vault);
    if (!codec) return undefined;
    const origin = settings.server;
    const clientId = settings.client;
    const scope = sha256(JSON.stringify([owner, origin, clientId, settings.seed, context.werkzeug_vault]));
    const state = settings.auth_sync;
    if (state === undefined) {
      // The previous Ed25519 seed must remain available to older versions.
      // Current Mesh registers a distinct ML-DSA device. Reopen the durable
      // winner before sending anything, including after a competing write.
      const created = createDevice(accountKeys);
      if (!created.ok) return undefined;
      const device = writeDeviceSettings(created.identity);
      created.identity.release();
      if (device === undefined) return undefined;
      settings.auth_sync = { scope, device, since: 0 };
      saveSettings(JSON.stringify(settings), text);
      return undefined;
    }
    if (!isObject(state) || state.scope !== scope || typeof state.since !== "number" ||
        !(state.since >= 0 && state.since <= 9007199254740991 && Math.floor(state.since) === state.since)) {
      return undefined;
    }
    const opened = readDeviceSettings(state.device, accountKeys);
    if (!opened.ok) return undefined;
    const identity: DeviceIdentity = opened.identity;
    const sign = accountSigner(selected.keys, accountKeys);
    const cacheId = scope + identity.device.keyId;
    if (cached?.scope !== cacheId || !sessionValid(cached.session.value, network.now())) cached = undefined;
    let attempt = cached ? undefined : network.login({
      origin, identity: { accountId: owner, publicKey: selected.keys.publicKey, clientId, restore: false },
      sign, now: network.now
    });
    let page: SyncPageState = { enabled: true, pending: false, cursor: "" };
    let request: ReturnType<typeof sync> | undefined;
    const prepare = codec.prepare;
    const checkpoint = state;
    let batch: ReturnType<typeof prepare>;
    // Legacy checkpoints can cover records skipped under a missing key.
    // Rebuild the bounded table from zero before each upload batch. Keep
    // partial pages in memory only, including acknowledgements on upload.
    const reader = prepare([], 0);
    let staged: RecordRow[] = [];
    let uploading = false;
    let since = 0;
    let highWater = state.since;
    let body = "";
    let complete = false;
    let saving: DocumentWrite | undefined;
    let pending = false;

    function cancel() {
      attempt?.cancel();
      request?.cancel();
      identity.release();
    }

    function poll(): string {
      if (!selected.current() || account.read(meshDeviceFile).text !== text) return "cancel";
      if (attempt) {
        const reply = attempt.poll();
        if (reply.state === "pending") return "wait";
        attempt = undefined;
        if (reply.state === "cancelled") return "cancel";
        if (reply.state !== "ready" || reply.session.accountId !== owner ||
            reply.session.clientId !== clientId || reply.session.origin !== origin) return "error";
        cached = { scope: cacheId, session: reply.session };
      }
      if (!cached || !reader) return "error";
      if (!request && !complete) {
        const current = store.snapshot();
        if (!current) return "error";
        if (!page.pending) {
          if (uploading) {
            const checked = reader.mergeRows(current.rows, staged);
            if (!checked || checked.changed) return "error";
            staged = [];
          }
          batch = uploading ? prepare(current.rows, limit) : reader;
        }
        if (!batch) return "error";
        const base = JSON.stringify({
          protocol_version: 6, app_id: "werkzeug", user_id_hash: owner, client_id: clientId,
          since_server_version: since, encrypted_records: page.pending ? [] : batch.records
        });
        const wire = buildSyncPageRequest(base, page, limit, !uploading || page.pending);
        if (!wire) return "error";
        body = wire;
        request = network.sync({
          origin, account: { accountId: owner, clientId }, appId: "werkzeug", session: cached.session,
          device: identity.device, sign, now: network.now, random: () => randomId() + randomId(),
          registered: cached.registered, body, maxBytes: 1048576
        }, null);
        return "wait";
      }
      if (request) {
        const reply = request.poll();
        if (reply.state === "pending") return "wait";
        request = undefined;
        if (reply.state === "cancelled") return "cancel";
        if (reply.state !== "ready" || reply.status !== 200 || reply.scope.origin !== origin ||
            reply.scope.accountId !== owner || reply.scope.appId !== "werkzeug") return "error";
        const next = acceptSyncResponse(body, reply.body, page, limit);
        if (!next) return "error";
        const parsed = parseJson(reply.body).value;
        if (!isObject(parsed) || !isObject(parsed.changes) || typeof parsed.server_version !== "number" ||
            parsed.server_version > 9007199254740991) return "error";
        const incoming = parsed.changes.encrypted_records ?? [];
        if (!Array.isArray(incoming)) return "error";
        cached.registered = reply.registration ?? undefined;
        if (parsed.server_version < highWater) return "error";
        highWater = parsed.server_version;
        const decoded = reader.merge(staged, incoming);
        if (!decoded) return "error";
        staged = decoded.rows;
        page = next;
        if (page.pending) return "page";
        complete = true;
      }
      if (!batch || !complete) return "error";
      if (saving) {
        if (saving.failed()) return "error";
        if (saving.conflict()) saving = undefined;
        else if (!saving.done()) return "wait";
      }
      if (!saving) {
        const current = store.snapshot();
        if (!current) return "error";
        const merged = batch.mergeRows(current.rows, staged);
        if (!merged) return "error";
        pending = merged.pending;
        if (merged.changed) {
          current.rows = merged.rows;
          saving = store.write(current);
          return saving ? "wait" : "error";
        }
      }
      const version = highWater;
      complete = false;
      saving = undefined;
      if (!uploading && pending) {
        uploading = true;
        since = version;
        return "page";
      }
      if (version !== checkpoint.since) {
        checkpoint.since = version;
        saveSettings(JSON.stringify(settings), text);
        if (!write) return "error";
      }
      return pending ? "more" : "done";
    }
    return { poll, cancel };
  }

  function background(): boolean {
    const time = network.now();
    if (write) {
      if (!write.done()) {
        if (!write.failed() && !write.conflict()) return false;
        refresh = 0;
      }
      write = undefined;
    }
    if (active) {
      const status = active.poll();
      if (status === "wait" || status === "page") return status === "page";
      active.cancel();
      active = undefined;
      if (status === "error" || status === "cancel") cached = undefined;
      due = time + (status === "error" ? 30 : 2);
      refresh = status === "done" ? time + 300 : 0;
      return status === "done" || status === "more";
    }
    if (time < due) return false;
    due = time + 2;
    const selected = select();
    if (!selected) {
      cached = undefined;
      refresh = 0;
      return false;
    }
    const current = store.snapshot();
    if (!current || (time < refresh && !current.rows.some((row) => row.dirty))) return false;
    const saved = account.read(meshDeviceFile);
    if (saved.ok && !saved.missing) active = round(selected, saved.text);
    return false;
  }

  // The command pins the original selection and settings. Only writes made
  // by this run may advance them. Never switch accounts on a retry.
  function foreground(selected: Selection, initial: string) {
    let expected = initial;
    let completed = false;
    let terminal = "";

    function finish(status: string): string {
      active?.cancel();
      active = undefined;
      terminal = status;
      return status;
    }

    function poll(): string {
      if (terminal) return terminal;
      if (active) {
        const status = active.poll();
        if (status === "wait" || status === "page") return "pending";
        if (status === "cancel" || status === "error") return finish(status);
        active.cancel();
        active = undefined;
        completed = true;
      }
      if (!selected.current()) return finish("cancel");
      if (write) {
        if (!write.done()) {
          if (write.conflict()) return finish("cancel");
          if (write.failed()) return finish("save-error");
          return "pending";
        }
        expected = written;
        write = undefined;
      }
      const saved = account.read(meshDeviceFile);
      if (!saved.ok || saved.missing || saved.text !== expected) return finish("cancel");
      // Include edits that arrived while the last checkpoint was settling.
      const latest = store.snapshot();
      if (!latest) return finish("error");
      if (completed && !latest.rows.some((row) => row.dirty)) return finish("done");
      active = round(selected, expected);
      return active || write ? "pending" : finish("error");
    }
    return { poll, cancel: () => finish("cancel") };
  }
  return { background, foreground };
}

export function authSync(
  account: RemovableDocuments,
  records: RemovableDocuments,
  key: LocalKey,
  select: () => Selection | undefined,
  network = http
) {
  return syncEngine(account, records, key, select, network).background;
}

export function startAuthSyncNow(
  account: RemovableDocuments,
  records: RemovableDocuments,
  key: LocalKey,
  selected: Selection,
  settings: string,
  network = http
) {
  return syncEngine(account, records, key, () => selected, network).foreground(selected, settings);
}
