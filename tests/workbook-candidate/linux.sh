#!/bin/sh
set -eu
cd "$(dirname "$0")"
sdk=../../../../ziran/ziran
python3 fixtures.py
"$sdk/node_modules/.bin/tsc" -p .
ZIRAN_DISTRIBUTION=direct "$sdk/ziran" build upgrade.tsx --target zx -o build/upgrade.zx
if [ "${1-}" = --zx ]; then
  # The private runner replaces HOME. Keep the SDK's local build dependencies
  # discoverable when the ZX provider cache needs a cold rebuild.
  if [ -f "$HOME/.local/sqlite3/include/sqlite3.h" ]; then
    export SQLITE_HOME="${SQLITE_HOME:-$HOME/.local/sqlite3}"
  fi
  if [ -f "$HOME/.local/lib/pkgconfig/libcurl.pc" ]; then
    export PKG_CONFIG_PATH="$HOME/.local/lib/pkgconfig${PKG_CONFIG_PATH:+:$PKG_CONFIG_PATH}"
    export LIBRARY_PATH="$HOME/.local/lib${LIBRARY_PATH:+:$LIBRARY_PATH}"
  fi
  XDG_CACHE_HOME="$PWD/build/test-cache" "$sdk/ziran" install
else
  ZIRAN_BUILD_JOBS=${ZIRAN_BUILD_JOBS:-2} "$sdk/ziran" build build/upgrade.zx --target native -o build/upgrade
fi
env -u DISPLAY -u WAYLAND_DISPLAY -u XAUTHORITY -u DBUS_SESSION_BUS_ADDRESS HARMONY_DESKTOP_RECOVERY=0 "$sdk/tools/private-app" python3 restart.py "$@"
