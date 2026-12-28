#!/bin/sh
# Build the same image tested by linux.sh before taking the shared USB device.
set -eu
cd "$(dirname "$0")"
package=xyz.waozi.werkzeug.workbook.upgrade.test
case ${1-} in
  ''|--build-only)
    ZIRAN_ANDROID_JOBS=${ZIRAN_ANDROID_JOBS:-1} ZIRAN_ANDROID_ABIS=armeabi-v7a \
      ZIRAN_ANDROID_PACKAGE="$package" ../../../../ziran/ziran/android/build.sh build "$PWD/build/upgrade.zx"
    ;;
  --device-only|--pool-device) ;;
  *) echo 'Usage: moto.sh [--build-only|--device-only|--pool-device]' >&2; exit 2 ;;
esac
aapt dump badging build/upgrade.apk | grep -F "package: name='$package'"
# Reject stale APKs before even querying the device.
unzip -p build/upgrade.apk assets/app.zx | cmp - build/upgrade.zx
[ "${1-}" != --build-only ] || exit 0
# android-test already holds the selected phone's lock for --pool-device.
if [ "${1-}" = --pool-device ]; then
  : "${ANDROID_SERIAL:?Run --pool-device through android-test}"
else
  ANDROID_SERIAL=ZE2223BQZT
  exec 9>"$HOME/.cache/harmony/moto.lock"
  flock -w 600 9
fi
phone() { adb -s "$ANDROID_SERIAL" "$@"; }
[ "$(phone get-state)" = device ]
case "$ANDROID_SERIAL:$(phone shell getprop ro.serialno)" in
  ZE2223BQZT:ZE2223BQZT|*:*:09231JEC206210|*._adb-tls-connect._tcp*:09231JEC206210) ;;
  *) echo 'Unexpected device' >&2; exit 1 ;;
esac
phone shell getprop ro.product.model
existing=$(phone shell pm list packages "$package")
[ -z "$existing" ] || { echo 'Upgrade test package already present' >&2; exit 1; }
cleanup() {
  phone uninstall "$package"
  remaining=$(phone shell pm list packages "$package")
  [ -z "$remaining" ]
}
phone install build/upgrade.apk
trap cleanup EXIT
marker() {
  attempt=0
  until phone logcat -d -T "$started" --pid="$pid" 'Ziran:I' '*:S' | grep -F "$1"; do
    attempt=$((attempt + 1))
    if [ "$attempt" -ge 30 ] || [ "$(phone shell pidof "$package")" != "$pid" ]; then
      phone logcat -d -T "$started" --pid="$pid" 'Ziran:I' '*:S' | tail -20 >&2
      exit 1
    fi
    sleep 1
  done
}
# Android 13 reports current focus under displays, Android 9 under windows.
focus_section=windows
if [ "$(phone shell getprop ro.build.version.sdk)" -ge 33 ]; then
  focus_section=displays
fi
chooser_focused() {
  phone shell dumpsys window "$focus_section" | grep 'mCurrentFocus=' | grep -Eq 'com[.](android|google[.]android)[.]documentsui/'
}
cancel_chooser() {
  marker "Checking native $1"
  attempt=0
  until chooser_focused; do
    attempt=$((attempt + 1))
    [ "$attempt" -lt 15 ] || exit 1
    sleep 1
  done
  # Never send Back to the underlying app or an unrelated activity.
  sleep 1
  [ "$(phone shell pidof "$package")" = "$pid" ] && chooser_focused || exit 1
  phone shell input keyevent BACK
}
for stage in saved restarted; do
  started=$(phone shell 'date +%s.000')
  phone shell am start -W -n "$package/com.ziran.app.ZxActivity"
  pid=$(phone shell pidof "$package")
  [ -n "$pid" ]
  marker "Upgrade $stage 642 45.5"
  if [ "$stage" = restarted ]; then
    cancel_chooser Open
    cancel_chooser 'Save As'
    marker 'Both native dialogs cancelled with draft intact'
  fi
  [ "$(phone shell pidof "$package")" = "$pid" ]
  phone shell run-as "$package" ls files/ziran/libraries/werkzeug-upgrade-test/
  phone shell am force-stop "$package"
done
