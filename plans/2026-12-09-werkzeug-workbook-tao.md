# Werkzeug and Workbook on Ziran: open work

Owner, 2026-12-09: "since workbook and werkzeug are all crucial apps that we
must acutaly fulyl migaret to tao our new ziran verison so we cannot jsut
erplace it wtih c acutalyl need to implment fulyl in our new tao ziran and
imlpmnet any moudles we are mising fulyl in our new system", "thta includes
all our werkzeug apsp taht we have".

Lane: codex-ziran-kryon-terminal-port. Done work is in git history. The full
behavior comparison with legacy Werkzeug a8c0099 is kept by the lane.

## Working on Linux

The dashboard, Mini, Pass (including the keyring), Auth (native QR and TOTP),
Calculator, Clock, Calendar, Gallery, Task Manager readings, and Workbook
embedded through Werkzeug's one-document broker. The final run against
published packages waits for SDK generation 5.

## Blocked: current modules for Werkzeug and Auth

Owner, 2026-12-13: Werkzeug and Auth move to the latest module versions and
are fully tested. Tried the same day and put back, because no consistent set
can be locked yet:

- The published package index is stuck at generation 22. The `package`
  workflow in this repository fails on every run that starts: modules pin
  peers at commits other than the ones pinned here (28 modules on
  2026-12-13), so `cohort.py build` refuses the cohort.
- The published `waozi/entity` does not link `startStandaloneAccounts`
  (`invalid linked global`), and the published `kryon/workbook` pins older
  `app`, `json`, `text` and `ui` than Entity does.

Once a consistent cohort, Entity and Workbook are published:

1. In `waozi/werkzeug/ziran.toml` rename `ziran/crypto-module` and
   `ziran/mesh-module` to `ziran/crypto` and `ziran/mesh`, declare every
   dependency as `latest`, and rename the same imports in `host/` and
   `apps/pass/cli.ts`. Run `ziran update` in Werkzeug and in Auth.
2. Upgrade both together: Auth's `ziran/storage` client must match the
   storage version of the Werkzeug host.
3. Test the native build with a private home, `WERK_DATA`, D-Bus session and
   keyring, and with copies of the owner's data.
4. Delete the packages `crypto-module`, `mesh-module` and `oqs-module`.

## Open, in order

1. **Legacy data carried over:** account, profile, Auth records and vault
   context from the legacy app, so existing data is never lost.
2. **Sync and devices:** Mesh sync (pause, queue, sealed changes), device links
   by QR code, and "Continue as".
3. **Desktop behavior:** flushing state when the window manager closes the
   window (needs the UI lane's close callback), per-window identity and title,
   the legacy exit status, opening files with `--bundle` and Open With.
4. **Workbook inside Werkzeug:** Open, Save As, export and multiple files.
5. **Headless and command line:** the Pass CLI, headless Auth and sync.
6. **Android end to end:** upgrade from the legacy release and device links.
7. **Browser:** URLs, offline use and site integration; packaging and
   installers.
8. **Task Manager:** the legacy dedicated NVIDIA path.
9. **Workbook engine:** a portable engine for new workbooks, CSV and hosts
   without Gnumeric (Android, web), behind the same `workbook.ts` surface,
   matching `cell` on its test files.
