#!/bin/sh
# Build the same image tested by linux.sh before taking the shared USB device.
set -eu
cd "$(dirname "$0")"
package=xyz.waozi.werkzeug.workbook.upgrade.test
ZIRAN_ANDROID_JOBS=2 ZIRAN_ANDROID_ABIS=armeabi-v7a ZIRAN_ANDROID_PACKAGE="$package" \
  ../../../../ziran/android/build.sh build "$PWD/build/upgrade.zx"
aapt dump badging build/upgrade.apk | grep -F "package: name='$package'"
phone() { adb -s ZE2223BQZT "$@"; }
exec 9>"$HOME/.cache/harmony/moto.lock"
flock -w 600 9
[ "$(phone get-state)" = device ]
existing=$(phone shell pm list packages "$package")
[ -z "$existing" ] || { echo 'Upgrade test package already present' >&2; exit 1; }
cleanup() {
  phone uninstall "$package"
  remaining=$(phone shell pm list packages "$package")
  [ -z "$remaining" ]
}
phone install build/upgrade.apk
trap cleanup EXIT
for stage in saved restarted; do
  phone shell am start -W -n "$package/com.ziran.app.ZxActivity"
  sleep 4
  pid=$(phone shell pidof "$package")
  [ -n "$pid" ]
  phone logcat -d --pid="$pid" 'Ziran:I' '*:S' | tail -20
  phone logcat -d --pid="$pid" 'Ziran:I' '*:S' | grep -F "Upgrade $stage 642 45.5"
  phone shell run-as "$package" ls files/ziran/libraries/werkzeug-upgrade-test/
  phone shell am force-stop "$package"
done
