# Werkzeug on Tao

Run `../../../ziran install` in both `apps/waozi/werkzeug` and
`apps/waozi/auth`. From the Werkzeug directory, `make check` checks the host
and guest code and `make` builds `build/werkzeug.zx`. The host embeds Pass,
Auth, Calculator, Clock, Calendar and Gallery as separate ZX images.
Set `BUILD_DIR` to select the host image output directory.

Pass `--app auth` to open a tool directly or `--mini` to open Mini Home.

On Linux, run `make linux` in the Werkzeug directory to build `build/werk`.
This executable embeds Task Manager and Workbook from their locked packages.
Run `build/werk --app taskmgr` or
`build/werk --app workbook` to open either directly. The Task Manager guest
has exclusive access to its Linux process and X11 window service.

Workbook uses the host's Gnumeric module and private workspace document
storage. Drag a supported spreadsheet onto the open Workbook tool to import
it into that workspace. The guest requests edits, saves, clipboard operations
and chart rendering through the host document service.

The host preserves the version-1 Home layout (`profile/home.json`) and the
original Pass files (`profiles.tsv`, `settings.cfg`, and `.kryon_pass_*.txt`).
The dashboard and migration modules accept host-scoped document storage so
writes can settle durably and compare against the last observed document.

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
On first native launch, Werkzeug imports the legacy account, profile and Auth
records. The account recovery, device settings and Auth records are sealed with
the device key before Werkzeug marks the migration complete. Legacy files stay
available for the original app.

## Android packaging

`packaging/android/build.sh` takes an edition (`debug`, `unsigned`, or
`signed`), the Tao entry, an APK path, a version code above 22, and the version
name. It keeps the `xyz.waozi.pass` package, target SDK 36, and Werkzeug label
and icon. `debug` supports private emulator builds. `unsigned` prepares an APK
for an external signer. `signed` reads `WERK_RELEASE_KEYSTORE`, `KEY_ALIAS`,
and `KEYSTORE_PASSWORD` from the environment and verifies the original Pass
certificate fingerprint before putting the APK at its final path.
