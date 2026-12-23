#!/bin/bash
# Install the package on a bare Ubuntu 24.04, open Workbook and Pass and photograph them:
# try-linux.sh FOLDER, inside a container.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends "$1"/werk_*.deb xvfb xauth imagemagick x11-utils libgl1-mesa-dri fonts-dejavu-core > /dev/null
for tool in workbook pass; do
    xvfb-run -a -s '-screen 0 900x760x24' sh -ec '
        werk --app "$1" & app=$!
        sleep 15
        kill -0 "$app" || { echo "$1 ended" >&2; exit 1; }
        import -window root "$2/$1.png"
        kill "$app"' sh "$tool" "$1/screens"
    # A window that never drew has a handful of colours.
    test "$(identify -format %k "$1/screens/$tool.png")" -gt 50
done
