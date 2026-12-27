#!/bin/sh
# Build the same image tested by linux.sh before taking the shared USB device.
set -eu
cd "$(dirname "$0")"
package=xyz.waozi.werkzeug.workbook.upgrade.test
case ${1-} in
  ''|--build-only)
    ZIRAN_ANDROID_JOBS=${ZIRAN_ANDROID_JOBS:-1} ZIRAN_ANDROID_ABIS=armeabi-v7a \
      ZIRAN_ANDROID_PACKAGE="$package" ../../../../ziran/android/build.sh build "$PWD/build/upgrade.zx"
    ;;
  --device-only) ;;
  *) echo 'Usage: moto.sh [--build-only|--device-only]' >&2; exit 2 ;;
esac
aapt dump badging build/upgrade.apk | grep -F "package: name='$package'"
# Reject stale APKs before even querying the device.
unzip -p build/upgrade.apk assets/app.zx | cmp - build/upgrade.zx
[ "${1-}" != --build-only ] || exit 0
phone() { adb -s ZE2223BQZT "$@"; }
exec 9>"$HOME/.cache/harmony/moto.lock"
flock -w 600 9
[ "$(phone get-state)" = device ]
[ "$(phone shell getprop ro.serialno)" = ZE2223BQZT ]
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
  pid=$(phone shell pidof "$package")
  [ -n "$pid" ]
  attempt=0
  until phone logcat -d --pid="$pid" 'Ziran:I' '*:S' | grep -F "Upgrade $stage 642 45.5"; do
    attempt=$((attempt + 1))
    if [ "$attempt" -ge 30 ] || [ "$(phone shell pidof "$package")" != "$pid" ]; then
      phone logcat -d --pid="$pid" 'Ziran:I' '*:S' | tail -20 >&2
      exit 1
    fi
    sleep 1
  done
  phone shell run-as "$package" ls files/ziran/libraries/werkzeug-upgrade-test/
  phone shell am force-stop "$package"
done
