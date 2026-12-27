#!/bin/sh
set -eu
umask 077
unset DISPLAY WAYLAND_DISPLAY XAUTHORITY DBUS_SESSION_BUS_ADDRESS
export HARMONY_DESKTOP_RECOVERY=0
runner='if [ "$#" -eq 1 ]; then
        exec 9<"$HOME"
        export XDG_RUNTIME_DIR="/proc/$$/fd/9/runtime"
    fi
    printf fixture | gnome-keyring-daemon --unlock --components=secrets
    gnome-keyring-daemon --start --components=secrets
    python3 tests/mesh-pair.py "$@"'
if [ "$#" -eq 0 ]; then
    exec ../../ziran/ziran/tools/private-app sh -eu -c "$runner" sh
fi
[ "$#" -eq 1 ] || exit 2
old=$(realpath "$1")
home=$(mktemp -d)
trap 'rm -rf "$home"' EXIT
mkdir "$home/runtime" "$home/files" "$home/sender"
# An extracted release can live outside private-app's allowed inputs.
# Use an empty environment, private keyring and loopback-only network.
env -i PATH="$PATH" HOME="$home" XDG_DATA_HOME="$home/data" XDG_CONFIG_HOME="$home/config" \
    XDG_CACHE_HOME="$home/cache" ZX_NAMESPACE_ROOT="$home/files" HARMONY_DESKTOP_RECOVERY=0 \
    unshare --map-current-user --keep-caps --net sh -eu -c '
    ip link set lo up
    exec setpriv --inh-caps=-all --ambient-caps=-all dbus-run-session -- sh -eu -c "$1" sh "$2"
' sh "$runner" "$old"
