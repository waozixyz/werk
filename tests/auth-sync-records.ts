import { print } from "ziran";
import { exit, writeError } from "ziran/process/process";
import { authSyncRecords } from "../host/auth-sync-records";
import { changeRecord } from "../host/record-table";
import type { RecordRow } from "../host/record-table";

function check(ok: boolean, name: string): void {
  if (!ok) {
    writeError("Auth sync: " + name + "\n");
    exit(1);
  }
}

const owner = "abababababababababababababababababababababababababababababababab";
const vault = "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f";
// Independent libsodium XChaCha20-Poly1305 vector for v1 RecordAd and
// plaintext 1700000000123 + LF + VÉtoile. BLAKE2b-8 key ID from hashlib.
const fixture = {
  collection: "private.werkzeug.v1.auth", id: "fixture", key_id: "40f68f4ad24e575b",
  nonce: vault.slice(0, 48), schema_version: 1,
  ciphertext: "aff53f4fa0e2bd9e037417fcf858fe2bc23347cc91b393c4ec041aa81c10110079c46a43c851"
};

function run(): number {
  const codec = authSyncRecords(owner, vault);
  const other = authSyncRecords("cd" + owner.slice(2), vault);
  if (!codec || !other) return 1;
  const read = codec.prepare([], 0);
  if (!read) return 1;
  const wrongVault = authSyncRecords(owner, owner);
  check(wrongVault !== undefined && wrongVault.prepare([], 0)?.merge([], [fixture]) === undefined,
    "missing key blocks the original ciphertext");
  const opened = read.merge([], [fixture]);
  check(opened !== undefined && opened.rows[0].value === "Étoile" &&
    opened.rows[0].updated === "1700000000123" && !opened.pending, "independent vector");
  check(other.prepare([], 0)?.merge([], [fixture]) === undefined, "account binding");
  const local: RecordRow[] = [];
  changeRecord(local, "fixture", "pending", false, "1700000000000", false);
  changeRecord(local, "second", "old", false, "999999999999999998", false);
  check(read.merge(local, [fixture]) === undefined && local[0].dirty,
    "newer remote value cannot discard a draft");
  const deletion = codec.prepare([{ ...local[0], deleted: true, value: "", updated: "1700000000124" }], 1);
  check(deletion !== undefined && read.merge(local, deletion.records) === undefined &&
    local[0].value === "pending", "newer tombstone cannot discard a draft");
  const first = codec.prepare(local, 1);
  if (!first) return 1;
  check(first.records.length === 1 && first.records[0].key_id === fixture.key_id &&
    first.records[0].updated_at === "2023-11-14T22:13:20.000Z", "upload format and limit");
  for (const invalid of [
    { ...fixture, id: "renamed" }, { ...fixture, key_id: "bad" },
    { ...fixture, nonce: "ff" + fixture.nonce.slice(2) },
    { ...fixture, ciphertext: fixture.ciphertext.slice(2) }
  ]) {
    check(first.merge(local, [fixture, invalid]) === undefined && local[0].dirty &&
      local[0].value === "pending", "invalid page rolls back");
  }
  const older = { ...fixture, key_id: "1111111111111111", ciphertext: "00" };
  const mixed = read.merge([], [older, fixture, older]);
  check(mixed === undefined, "missing vault blocks the entire page");
  const ignored = read.merge([], [{ ...fixture, collection: "elsewhere" }]);
  check(ignored !== undefined && !ignored.changed, "unrelated collection");
  const accepted = first.merge(local, []);
  check(accepted !== undefined && accepted.changed && accepted.pending &&
    !accepted.rows[0].dirty && accepted.rows[1].dirty, "only acknowledge uploaded stamp");
  changeRecord(local, "fixture", "edited", false, "1700000000123", false);
  const retry = first.merge(local, [fixture]);
  check(retry === undefined && local[0].dirty && local[0].value === "edited", "concurrent edit and equal stamp");
  const page = codec.prepare(local, 0);
  check(page !== undefined && page.records.length === 0 && page.merge(local, [])?.pending === true,
    "download-only page");
  changeRecord(local, "second", "", true, "1", false);
  const all = codec.prepare(local, 100);
  if (!all) return 1;
  check(all.records[1].updated_at === "0708-07-05T01:46:39.999Z", "legacy four-digit year");
  const remote = read.merge([], all.records);
  if (!remote) return 1;
  check(remote.rows.length === 2 && remote.rows[1].deleted && !remote.pending &&
    remote.rows[1].updated === "999999999999999999", "exact tombstone");
  const stale = read.merge(remote.rows, first.records);
  check(stale !== undefined && !stale.changed && stale.rows[0].value === "edited", "stale replay");
  const full: RecordRow[] = [];
  for (let i = 0; i < 256; i++) changeRecord(full, "r" + i, "x", false, "1", false);
  check(read.merge(full, [fixture]) === undefined, "capacity failure");
  print("PASS Auth sync wire, binding, atomic merge, queue, conflicts, timestamps and tombstones");
  return 0;
}
exit(run());
