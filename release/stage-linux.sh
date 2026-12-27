#!/bin/bash
# Package existing build/werk and build/pass. Usage: stage-linux.sh OUTPUT
# Requires patchelf and appimagetool on PATH. Does not build or install the app.
set -euo pipefail
umask 022
app=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$1"
out=$(cd "$1" && pwd)
cd "$app"
version=$(sed -n 's/^export const version = "\([0-9.]*\)";$/\1/p' version.ts)
machine=$(uname -m)
deb=$(dpkg --print-architecture)
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
prefix=$work/tree/usr
lib=$prefix/lib/werk
mkdir -p "$lib/lib" "$prefix/bin" "$prefix/share/applications" \
    "$prefix/share/mime/packages" "$prefix/share/metainfo" "$prefix/share/doc/werk"

install -m755 build/werk "$lib/werk"

# Bundle dependencies except the system C library, graphics stack and Wayland.
ldd "$lib/werk" > "$work/needs"
awk '$2 == "=>" && $3 ~ /^\// { print $1, $3 }' "$work/needs" | while read -r name path; do
    case $name in
        libc.so.* | libm.so.* | libdl.so.* | libpthread.so.* | librt.so.* | libresolv.so.*) continue ;;
        libEGL.so.* | libGLESv2.so.* | libGLdispatch.so.* | libwayland-client.so.*) continue ;;
    esac
    install -m644 "$path" "$lib/lib/$name"
done
# The path in the program also counts for the libraries it loads, and unlike
# LD_LIBRARY_PATH it doesn't reach the programs that Werkzeug opens.
find "$lib/lib" -type f -name '*.so*' -exec patchelf --remove-rpath {} +
patchelf --force-rpath --set-rpath '$ORIGIN/lib' "$lib/werk"
# GTK needs a MIME database to identify PNGs on minimal systems.
install -Dm644 /usr/share/mime/mime.cache "$lib/share/mime/mime.cache"

cat > "$prefix/bin/werk" <<'SH'
#!/bin/sh
set -eu
app=$(dirname "$(readlink -f "$0")")/../lib/werk
unset ZIRAN_INSTALLED_APP
export XDG_DATA_DIRS="${XDG_DATA_DIRS:-/usr/local/share:/usr/share}:$app/share"
exec "$app/werk" "$@"
SH
chmod 755 "$prefix/bin/werk"
install -m644 packaging/linux/*.desktop "$prefix/share/applications/"
install -m644 packaging/linux/werk-bundle.xml "$prefix/share/mime/packages/"
install -m644 packaging/linux/xyz.waozi.werk.appdata.xml "$prefix/share/metainfo/"
install -m644 LICENSE README.md "$prefix/share/doc/werk/"
install -m644 packaging/linux/icons/LICENSE-MingCute.txt "$prefix/share/doc/werk/MingCute-LICENSE.txt"
for icon in packaging/linux/icons/*.png packaging/android/res/drawable-nodpi/werkzeug_icon.png; do
    name=$(basename "$icon")
    [ "$name" != werkzeug_icon.png ] || name=werk.png
    install -Dm644 "$icon" "$prefix/share/icons/hicolor/512x512/apps/$name"
done

bash release/check-linux.sh "$work/tree"

# The archive runs from any folder: ./werk
name=werk-linux-$deb
mkdir "$work/$name"
cp -r "$prefix/bin" "$prefix/lib" LICENSE README.md "$work/$name/"
install -m644 packaging/android/res/drawable-nodpi/werkzeug_icon.png "$work/$name/icon.png"
ln -s bin/werk "$work/$name/werk"
bash release/check-linux.sh "$work/$name"
tar -C "$work" --owner=0 --group=0 -czf "$out/$name.tar.gz" "$name"

name=pass-cli-linux-$deb
mkdir "$work/$name"
cp build/pass LICENSE README.md "$work/$name/"
chmod 755 "$work/$name/pass"
tar -C "$work" --owner=0 --group=0 -czf "$out/$name.tar.gz" "$name"

cp -r "$prefix" "$work/AppDir-usr"
mkdir "$work/tree/DEBIAN"
cat > "$work/tree/DEBIAN/control" <<CONTROL
Package: werk
Version: $version
Architecture: $deb
Maintainer: Waozi <waozi@proton.me>
Installed-Size: $(du -sk "$prefix" | cut -f1)
Depends: libc6 (>= 2.39), libegl1, libgles2, libwayland-client0
Section: utils
Priority: optional
Homepage: https://werk.waozi.xyz/
Description: small private tools: passwords, two-factor codes, calendar, workbook
 Pass derives repeatable passwords locally without a password database, Auth
 shows two-factor sign-in codes, and Calculator, Clock, Calendar, Gallery,
 Workbook and Task Manager cover everyday work. It all stays on the device.
CONTROL
dpkg-deb --root-owner-group --build "$work/tree" "$out/werk_${version}_$deb.deb"

mkdir "$work/AppDir"
mv "$work/AppDir-usr" "$work/AppDir/usr"
install -m644 packaging/linux/xyz.waozi.werk.desktop "$work/AppDir/"
install -m644 packaging/android/res/drawable-nodpi/werkzeug_icon.png "$work/AppDir/werk.png"
ln -s usr/bin/werk "$work/AppDir/AppRun"
ARCH=$machine APPIMAGE_EXTRACT_AND_RUN=1 appimagetool \
    --mksquashfs-opt=-processors --mksquashfs-opt=1 "$work/AppDir" "$out/werk-$version-$machine.AppImage"
