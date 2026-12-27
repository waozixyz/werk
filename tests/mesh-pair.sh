#!/bin/sh
set -eu
umask 077
unset DISPLAY WAYLAND_DISPLAY XAUTHORITY DBUS_SESSION_BUS_ADDRESS
export HARMONY_DESKTOP_RECOVERY=0
../../ziran/tools/private-app sh -eu -c '
    printf fixture | gnome-keyring-daemon --unlock --components=secrets
    gnome-keyring-daemon --start --components=secrets
    python3 tests/mesh-pair.py
'
