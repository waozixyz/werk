#!/bin/sh
# Each run owns its X server, D-Bus session, keyring and synthetic tool data.
set -eu
umask 077
home=$(mktemp -d)
trap 'rm -rf "$home"' EXIT
mkdir "$home/runtime"
exec 9<"$home"
env -i PYTHONPATH="$(python3 -m site --user-site)" PATH="$PATH" HOME="$home" XDG_DATA_HOME="$home/data" XDG_CONFIG_HOME="$home/config" \
    XDG_CACHE_HOME="$home/cache" XDG_RUNTIME_DIR="/proc/$$/fd/9/runtime" \
    WERK_PRIVATE_TEST=1 HARMONY_DESKTOP_RECOVERY=0 WERK_SYNC_SERVER=https://sync.example.invalid \
    xvfb-run -a -s '-screen 0 1280x960x24 -nolisten tcp' dbus-run-session -- sh -eu -c '
    printf fixture | gnome-keyring-daemon --unlock --components=secrets
    gnome-keyring-daemon --start --components=secrets
    python3 tests/window-state.py "$@"
' sh "$@"
