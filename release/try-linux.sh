#!/bin/bash
# Start the .deb, the .tar.gz and the AppImage on a bare Ubuntu 24.04, open Workbook and Pass
# in each and photograph them: try-linux.sh FOLDER, inside a container.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
cd "$1"
mkdir -p screens
apt-get update -qq
# Only what the package itself asks for, and a display.
apt-get install -y -qq --no-install-recommends ./werk_*.deb xvfb xauth imagemagick libgl1-mesa-dri fonts-dejavu-core > /dev/null
tar -xzf werk-linux-*.tar.gz -C /opt
export APPIMAGE_EXTRACT_AND_RUN=1
chmod +x werk-*.AppImage

try() { # name, program
    for tool in workbook pass; do
        xvfb-run -a -s '-screen 0 900x760x24' sh -ec '
            "$1" --app "$2" & app=$!
            sleep 15
            kill -0 "$app" || { echo "$1 --app $2 ended" >&2; exit 1; }
            import -window root "$3"
            kill "$app"' sh "$2" "$tool" "screens/$1-$tool.png"
        # A window that never drew has a handful of colours.
        test "$(identify -format %k "screens/$1-$tool.png")" -gt 50
    done
}
try deb werk
apt-get remove -y -qq werk > /dev/null
try tar /opt/werk-linux-*/werk
try appimage "$PWD"/werk-*.AppImage
