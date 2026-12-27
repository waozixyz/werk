#!/bin/bash
# Run after make linux. Needs release packaging tools (appimagetool on PATH),
# Xvfb, xauth, python3-{gi,xlib,pil}, shared-mime-info and desktop-file-utils.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
# AppImage runtimes may cache extracted trees under TMPDIR.
export TMPDIR="$work"
unset DISPLAY WAYLAND_DISPLAY XAUTHORITY DBUS_SESSION_BUS_ADDRESS
"${ZIRAN:-../../ziran/ziran/ziran}" build tests/external-bundle.tsx --target zx -o "$work/external 'tool'.zx"
export NO_AT_BRIDGE=1 HARMONY_DESKTOP_RECOVERY=0 HOME="$work/home" WERK_DATA="$work/werk"
export XDG_CONFIG_HOME="$HOME/config" XDG_DATA_HOME="$HOME/data" XDG_CACHE_HOME="$HOME/cache"
export XDG_STATE_HOME="$HOME/state" XDG_RUNTIME_DIR="$work/runtime" XDG_CONFIG_DIRS="$HOME/config"
mkdir -m700 "$HOME" "$XDG_RUNTIME_DIR"
export DPKG_DEB_THREADS_MAX=1 DPKG_DEB_COMPRESSOR_TYPE=gzip LP_NUM_THREADS=1
bash release/stage-linux.sh "$work/out"
version=$(sed -n 's/^export const version = "\([0-9.]*\)";$/\1/p' version.ts)
arch=$(dpkg --print-architecture)
cd "$work"
deb=out/werk_${version}_$arch.deb
for field in Package:werk Version:"$version" Architecture:"$arch"; do
    test "$(dpkg-deb -f "$deb" "${field%:*}")" = "${field#*:}"
done
if dpkg-deb -f "$deb" Depends | grep -Ei "gnumeric|goffice|libspreadsheet|libgsf"; then exit 1; fi
dpkg-deb -x "$deb" 'deb prefix'
tar -xzf "out/werk-linux-$arch.tar.gz"
tar -xzf "out/pass-cli-linux-$arch.tar.gz"
image=out/werk-$version-$(uname -m).AppImage
test "$(APPIMAGE_EXTRACT_AND_RUN=1 "$image" --version)" = "werk $version"
"$image" --appimage-extract > extract.log
cmp "pass-cli-linux-$arch/pass" "$root/build/pass"
test "$("pass-cli-linux-$arch/pass" --version)" = "pass $version"
export prefix="$work/deb prefix/usr"
diff -qr "$prefix" squashfs-root/usr
diff -qr "$prefix/lib" "werk-linux-$arch/lib"
for tree in "$prefix" "werk-linux-$arch" squashfs-root/usr; do
    bash "$root/release/check-linux.sh" "$tree"
done
cmp squashfs-root/xyz.waozi.werk.desktop "$prefix/share/applications/xyz.waozi.werk.desktop"
cmp squashfs-root/werk.png "$prefix/share/icons/hicolor/512x512/apps/werk.png"
cmp "werk-linux-$arch/icon.png" squashfs-root/werk.png
for launcher in "$prefix/bin/werk" "werk-linux-$arch/werk" squashfs-root/AppRun; do
    test "$("$launcher" --version)" = "werk $version"
done
export PATH="$prefix/bin:/usr/bin:/bin" XDG_DATA_DIRS="$prefix/share"
desktop-file-validate "$prefix"/share/applications/*.desktop
update-desktop-database "$prefix/share/applications"
update-mime-database "$prefix/share/mime"
export G_DEBUG=fatal-criticals
xvfb-run -a -s '-screen 0 1024x900x24 -nolisten tcp' python3 "$root/tests/linux-install.py" "$arch"
