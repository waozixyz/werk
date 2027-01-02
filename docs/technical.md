[Back to the app](../README.md)

Commands below run from the repository root unless stated otherwise.

# Werkzeug on Ziran

Clock comes from the separate `../../kryon/clock` checkout. Its guest and
Android scheduler share source with the standalone Clock app. Werkzeug keeps
Clock data in its own private storage.

Run `make setup` in `Projects/waozi/werkzeug` to install the application locks and
link the host and guests against the same SDK. Run `make check` to check the
entry points and build the embedded tools. `make` builds `build/werkzeug.zx`.
The TSX screens use the Ziran compiler and SDK implementations of `react`,
`react-native` and `@mui/material`. Pass, Auth, Calculator, Clock, Calendar and
Gallery run as separate ZX images. Linux and Android also load Task Manager
and Workbook. `make web` bundles the browser Workbook editor in Werkzeug and
writes `build/werkzeug-web.html`. The browser has no OS process service.

Pass `--app auth` to open a tool directly or `--mini` to open Mini Home.
`--bundle PATH` opens an external app image as its own tool with private
storage and no Werkzeug services. A file that is not an app image, does not
identify itself or uses a built-in tool id exits with status 1 and
`Werkzeug: incompatible app bundle`.

Workbook uses the Ziran Spreadsheet and Formula modules on all targets.
The `.gnumeric` file format is supported without the Gnumeric runtime.
Run `make linux` in the Werkzeug directory to build `build/werk`.
This executable embeds Task Manager and Workbook from their sibling repositories.
Run `build/werk --app taskmgr` or
`build/werk --app workbook` to open either directly. The Task Manager guest
has exclusive access to its Linux process and X11 window service.

After `make linux`, run `bash tests/linux-install.sh` with the tools listed
in its header. It stages the current binaries as a Debian package, AppImage
and two tar archives in a temporary directory. It checks versions, desktop
entries, icons and the `.zx` handler, then opens and closes the extracted
launchers under Xvfb. This leaves the system installation untouched.

`make linux` also builds `build/pass`, the command-line Pass generator. It
takes the same options, `profiles.json` settings and exit statuses as the
original `pass` command. It reads the master password from an argument,
`LESSPASS_MASTER_PASSWORD`, a hidden prompt or an `openssl enc` vault, and
`--copy` keeps the password on the X11 clipboard after the command exits
without `xclip`.

`build/werk auth list|code|import|rename|sites|remove` reads and changes Auth's
accounts without opening a window. It loads the embedded Auth guest with the
same record and crypto services as the tool, so its JSON, messages and exit
statuses match the original `werk auth`. It reads otpauth links, Google
Authenticator export links and unencrypted Aegis JSON from FILE or standard
input. These commands operate on this device’s records.

`build/werk sync status` shows the migrated server, the saved sync preference
and the number of active Auth accounts. `build/werk sync pause` and
`build/werk sync resume` change that preference for the unlocked migrated
account. The workspace transfers changes in the background. Run
`build/werk sync now` for an immediate transfer without opening a window.
It exits successfully once the changes and server version are saved.

On a device without an account, `build/werk sync create` creates one and
`build/werk sync key [FILE]` imports a Mesh key. For a plain key, omit FILE
to read it from standard input. For an encrypted key, pass the file path and
enter the passphrase when prompted. The preferred Profile node or an explicit
`WERK_SYNC_SERVER` sets the destination. The account is saved locally before
the first transfer. If that transfer fails, retry with `build/werk sync now`.

To link two devices, run `build/werk sync show` on the account holder and
`build/werk sync join` on the other device. Paste the private one-time link
at the prompt. Check the six digits on both devices before typing `yes`.
Confirm the import on the receiving device. Both devices must use the same
node. The 12-character codes from 0.4.7 use a different protocol. Upgrade
both devices, then generate a fresh link on the account holder. A legacy
code is rejected locally without contacting the node. Native Profile can also show and scan Entity QR links. Selecting an
account in Profile leaves Auth sync off. On a fresh device linked to a
Werkzeug account, check the selected node in Profile and run `build/werk sync resume` to enable transfers. This first binding requires an empty Auth store
and a Werkzeug vault in the account recovery.

Workbook uses private workspace document storage. Drag a supported spreadsheet onto the open Workbook tool to import
it into that workspace. The guest requests edits, saves, clipboard operations
and chart data through the host document service. The guest draws the charts.

The host preserves the version-1 Home layout (`profile/home.json`) and the
original Pass files (`profiles.tsv`, `settings.cfg`, and `.kryon_pass_*.txt`).
The dashboard and migration modules accept host-scoped document storage so
writes can settle durably and compare against the last observed document.

Open **Profile → Appearance** to change the theme, accent, text size,
contrast or motion settings. Werkzeug uses the shared Entity profile for Home
and its tools. The standalone Clock and Workbook retain their own preferences.
In **Edit Home**, drag the handle to reorder an app or select its current
placement to switch between Widget, Pinned and Hidden. Done saves the layout.

`host/home.tsx` renders Home and Mini Home from the running host's tool catalog.
The host supplies its tool and profile navigation, Gallery preview handles and
private layout storage. Clock and Calendar cards use the local civil time.
Gallery previews arrive as handles from the host, keeping filesystem access in
its own module.

`host/workspace.tsx` opens each tool as an embedded ZX image. The tool receives
its own private directory through the host's document broker. Commit and
compare-and-write IDs belong to that tool instance. When the window manager
closes Werkzeug, the open tool saves first. The window stays open while its
writes settle, and Werkzeug exits with status 1 if they have not saved after
five seconds. Pass opens after migration has settled. Entity supplies the Profile screen and its local account state.

Run `sh tests/window-state.sh` after `make linux` with Xvfb, xauth, xdotool,
Python Xlib, dbus-run-session and gnome-keyring-daemon. The test edits Home,
Auth, Calculator, Calendar, Clock, Gallery and Pass in a temporary account,
sends `WM_DELETE_WINDOW` and checks the saved values after exit. It also
blocks a Calculator write and checks both a failed exit and a successful
retry. Task Manager has no persistent edits. Use `tests/workbook-roundtrip.py`
for Workbook. Run `sh tests/window-state.sh --legacy /path/to/usr/bin/werk`
against an extracted 0.4.7 deb to check normal exits with its own bundles.

After `make linux`, run `make -j1 test-repeat-upgrade` with Python 3.10+,
`dbus-run-session` and `gnome-keyring-daemon`. The test uses temporary homes,
a private keyring and synthetic legacy data. It checks recovery and sealed
records twice, then runs Pass, Auth and sync status across fresh processes
with an intervening edit. To exercise an extracted Linux release, run
`sh tests/repeat-upgrade.sh /absolute/path/to/werk /absolute/path/to/pass`
with the two 0.4.7 executables. The old CLI creates an account with an
unreachable loopback node, imports synthetic Auth rows and removes one.
The current CLI checks the upgrade, pause, resume and an offline edit.
Both Pass binaries must reproduce the same two reference passwords.

For a live loopback test, build the sibling `../mesh-server` with `make build`
and run `make -j1 test-mesh-pair` here after `make linux`. It needs the same
keyring tools, `tools/private-app`, Python `pexpect`, `qrcode` and Pillow.
The test starts a temporary Mesh node and registers the Werkzeug Auth scope.
Two private Linux profiles pair using a QR image decoded by `ziran/qr`, compare
the six digits and confirm on both sides. Each side queues an edit while
paused, resumes and verifies it on the peer. The final deletion must propagate.
The node, keyring and both profiles are discarded on exit. Run
`sh tests/mesh-pair.sh /absolute/path/to/0.4.7/werk` to seed the account and
first record with a published client. After upgrading, the new peer must
receive the record and its website. The old client must see its deletion.

For the USB Moto e6 play, run `sh tests/mesh-moto.sh --build-only` and then
`sh tests/mesh-moto.sh --device-only` with the same Linux and Mesh builds.
The debug app uses Werkzeug’s Android network policy. HTTP is limited to
loopback for local Mesh development. The test maps one unused port over USB,
decodes a synthetic grayscale QR frame on Android and checks the six digits
before either side approves. The device migrates a separate set of sealed
0.4.7 account and Auth fixtures with the Android Keystore. Linux sees a
deletion queued while paused only after the app restarts and resumes sync. The runner refuses a pre-existing test package and removes the test
installation and its own port mapping on exit.

For a second Linux machine running a headless peer, build the Auth guest,
then run `../../ziran/ziran/ziran build tests/mesh-client.ts --target native -o build/test-mesh-client`.
This test entry point runs the same `auth` and `sync` commands as `werk`.
Use a temporary home with its own session bus and keyring, `XDG_DATA_HOME=$HOME/data`,
`WERK_DATA=$HOME/werk-test` and `WERK_SYNC_SERVER` pointing to the same private
loopback node on both machines. Transfer the QR image to the second machine,
decode it with `build/test-link-qr` in a private working directory and feed the
result to `sync join` on stdin. Compare the digits before approving either side.
Repeat the pause, edit, resume and deletion sequence from `tests/mesh-pair.py`.

On first native launch, Werkzeug imports the legacy account, profile and Auth
records. The account recovery, device settings and Auth records are sealed with
the device key before Werkzeug marks the migration complete. Legacy files stay
available for the original app.

The native workspace syncs Auth changes for a signed-in, unlocked migrated
account with its original vault and sync enabled. Opening Profile or closing
Werkzeug cancels the transfer. The device signs requests with a separate
ML-DSA key stored in the sealed device settings. The migration preserves the
old device seed. A download advances its saved server version only after
all pages have reached local storage. An interrupted download can replay.

Before its first save in the new format, Android opens the newer of `workbook.gnumeric` and `workbook.json` in each
private document slot. JSON wins when both timestamps match. Saving atomically writes
`document.gnumeric` and leaves both original files intact. Subsequent launches
use this saved file. Numbered slots follow the same rule.

## Android packaging

`packaging/android/build.sh` takes an edition (`debug`, `unsigned`, or
`signed`), the TSX entry, an APK path and a version code above 22. It reads the
version name from `version.ts`, which also sets `werk --version` and
`pass --version`. It keeps the `xyz.waozi.pass` package, target SDK 36, and Werkzeug label
and icon. `make android` builds `build/werkzeug.apk` as Werkzeug Dev
(`xyz.waozi.werkzeug.debug`). It installs beside the signed app. Full Android
process visibility requires the DUMP and Usage Access grants described in
[Task Manager’s Android setup](../../taskmgr/docs/technical.md#android), applied to the Werkzeug Dev package. The host exposes
that service only to the Task Manager guest. `unsigned` prepares an APK
for an external signer. `signed` reads `WERK_RELEASE_KEYSTORE`, `KEY_ALIAS`,
and `KEYSTORE_PASSWORD` from the environment and verifies the original Pass
certificate fingerprint before putting the APK at its final path.

## Website

[Werkzeug](https://werk.waozi.xyz/) links to the [browser app](https://werk.waozi.xyz/app/).
Run `make site` after setup with Python 3.11+ and ImageMagick installed. Serve
an extracted `build/werkzeug-site.zip` at the site root to preview it. With
Cloudflare Pages access, `make deploy-site` rebuilds and publishes to the
existing `pass` project, shared by werk.waozi.xyz and pass.waozi.xyz.

To open Werkzeug offline, visit `/app/` over HTTPS or localhost and let the
first download finish. Bookmark that address or install the browser app.
The standalone HTML5 ZIP uses the folder where you serve it. The service
worker caches the app page, runtime, icons and manifest. It leaves the
landing page and account requests outside the cache. Updates take effect
after all Werkzeug tabs close and the complete download passes integrity checks.

In the browser, open Profile and choose **Continue as** to use a shared
Waozi account. Cancel keeps Werkzeug signed out. An existing selection,
including a temporary one, stays selected. Continuing does not unlock a
vault or enable Auth sync.

Run the command at the top of `tests/shared-sign-in.mjs` on Linux with
Chromium, the Ziran JavaScript dependencies and the sibling website checkout.
It serves the built app and account hub in an isolated browser with synthetic
accounts and no external network access.
Use the same command with `tests/workbook-browser.mjs` for the embedded editor.
It exercises edits, reload, Open, cancellation, CSV and Gnumeric downloads.
The browser and native round-trip tests require `WORKBOOK_SAMPLES`.
Generate their inputs in a fresh temporary directory from Werkzeug with
`export WORKBOOK_SAMPLES="$(mktemp -d)"` and
`python3 ../../kryon/workbook/tests/synthetic_workbooks.py "$WORKBOOK_SAMPLES"`.
The candidate tests generate their inputs directly.
The broker and upgrade tests take an explicit `SAMPLES` directory.

The landing page lives in `site/`. The build reads tool names from the app
catalog and resizes its artwork. Add a description to `packaging/web/site.py`
when adding a browser tool. Each direct link uses the app’s `--app` argument.
Runtime files share a content-addressed directory, so one deployment updates
JavaScript, Wasm, workers and the ZX image together.
After `make site`, run `tests/browser-site.mjs` with the isolated browser command
above. It reads the ZIP directly and checks each launcher, Home, Mini, offline
access to Workbook in the loaded app and a failed runtime download.

Run `tests/cold-launch.mjs` the same way, optionally passing a standalone
HTML5 ZIP as its argument. It checks Chromium installability and verifies a single
transfer each for the ZX image and Wasm with the site's immutable cache policy.
It serves a damaged update, stops the loopback server and restarts Chromium with
the same disposable profile to open Home, Workbook and Pass offline.

## CI and releases

Gitea checks the release scripts on every push to `master`. The GitHub mirror
runs builds on `master` and pull requests targeting it, covering Linux on both architectures,
the browser build and a universal Android build. CI checks the Linux packages on
bare Ubuntu, repeats a synthetic upgrade and checks both Android architectures.
It caches pinned dependencies separately from the application commit. Ordinary
builds have no signing step and cannot publish.

1. Keep the version heading undated while acceptance checks are outstanding.
   Use a candidate signed with the original Pass certificate for the phone check.
2. Test the update on a phone with made-up data. Save it in the last public
   version, install the new version on top, and compare. Do the same on Linux.
   Check everything the changelog lists as kept, one by one:
   - Pass: profiles and settings, and the same password for the same entries.
   - Auth: every account, with the same codes.
   - Account: the same keys and recovery, name, picture and appearance.
   - Workbook: the document opens with all its cells and formulas.
3. On Android, test both timestamp orders of `workbook.gnumeric` and
   `workbook.json`. Check both originals byte for byte before and after a failed
   save, a successful retry and reopening `document.gnumeric`.
4. Correct the changelog if anything is not kept, or fix it first.
5. For an authorized release, move the changes into `## [X.Y.Z] - YYYY-MM-DD`,
   run `./update_version.sh` and push the release commit to Gitea master. The
   script advances the Android version code once when the app version changes.
   GitHub detects the dated version on the mirrored master commit and builds
   all targets. Android includes universal, ARMv7,
   ARM64, F-Droid and Google Play APKs. CI checks that Play Billing appears
   only in the Google Play edition.
   Only after every platform passes does it sign the APKs, verify the original
   certificate, generate the appcast and checksums and publish the same run's files.
   The release job checks both master revisions before creating the GitHub tag.
   For a tag push it requires the same tag on both servers. Each signed edition
   must match the 0.4.7 certificate and the new version name and code. For phone
   acceptance, add `Release-Draft: true` as a Git trailer on the dated release
   commit. GitHub stages the checked assets in a draft. Keep it in draft until
   the physical upgrade passes and publish those same verified files. Workflow
   artifacts on the public mirror are accessible separately from the release.
