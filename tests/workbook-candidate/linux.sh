#!/bin/sh
set -eu
cd "$(dirname "$0")"
sdk=../../../../ziran
python3 fixtures.py
"$sdk/node_modules/.bin/tsc" -p .
ZIRAN_DISTRIBUTION=direct "$sdk/ziran" build upgrade.tsx --target zx -o build/upgrade.zx
ZIRAN_BUILD_JOBS=2 "$sdk/ziran" build build/upgrade.zx --target native -o build/upgrade
env -u DISPLAY -u WAYLAND_DISPLAY -u XAUTHORITY -u DBUS_SESSION_BUS_ADDRESS HARMONY_DESKTOP_RECOVERY=0 "$sdk/tools/private-app" python3 restart.py
