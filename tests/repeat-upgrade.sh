#!/bin/sh
set -eu
umask 077
if [ "$#" -ne 0 ]; then
    [ "$#" -eq 2 ] || exit 2
    set -- "$(realpath "$1")" "$(realpath "$2")"
fi
home=$(mktemp -d)
trap 'rm -rf "$home"' EXIT
mkdir "$home/runtime" "$home/legacy"
mkdir "$home/identity"
env -i PATH="$PATH" LD_LIBRARY_PATH="${WERK_TEST_LIBRARY_PATH:-}" HOME="$home/identity" XDG_DATA_HOME="$home/identity/data" \
    XDG_CONFIG_HOME="$home/identity/config" WERK_DATA="$home/identity/werk-test" \
    build/test-identity-migration
# Keep the keyring Unix socket path short even under a long managed TMPDIR.
exec 9<"$home"
# Start the session bus only after removing all desktop and credential settings.
env -i PATH="$PATH" LD_LIBRARY_PATH="${WERK_TEST_LIBRARY_PATH:-}" HOME="$home" XDG_DATA_HOME="$home/data" XDG_CONFIG_HOME="$home/config" \
    XDG_CACHE_HOME="$home/cache" XDG_RUNTIME_DIR="/proc/$$/fd/9/runtime" WERK_DATA="$home/werk-test" \
    WERK_SYNC_SERVER=https://127.0.0.1:1 dbus-run-session -- sh -eu -c '
    printf fixture | gnome-keyring-daemon --unlock --components=secrets
    gnome-keyring-daemon --start --components=secrets
    cd "$HOME/legacy"
    script="$1/tests/repeat-upgrade.py"
    shift
    python3 "$script" "$@"
' sh "$PWD" "$@"
