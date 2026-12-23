#!/bin/bash
# Build and pack Werkzeug and the pass command for this computer's processor.
# Usage: linux.sh OUTPUT, in the folder that source.py filled and prepare.py installed.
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
mkdir -p "$lib/lib" "$lib/plugins" "$prefix/bin" "$prefix/share/applications" \
    "$prefix/share/mime/packages" "$prefix/share/metainfo" "$prefix/share/doc/werk"

# Accounts use ML-DSA, which OpenSSL has since 3.5, and live updates use the WebSockets
# of curl since 8.11. Ubuntu 24.04 has neither.
fetch() { # address, SHA-256, folder
    mkdir "$3"
    curl -fsSL --retry 3 "$1" -o "$3.tar"
    echo "$2  $3.tar" | sha256sum -c -
    tar -xf "$3.tar" --strip-components=1 -C "$3"
}
fetch https://github.com/openssl/openssl/releases/download/openssl-3.5.10/openssl-3.5.10.tar.gz \
    809c73022dfbda5dc7c6c6908cb838d59cbbace61c02f4e6b5cbf0b3c456ca03 "$work/ssl"
(cd "$work/ssl" && ./Configure --prefix="$work/own" --libdir=lib no-tests no-docs > /dev/null &&
    make -s -j"$(nproc)" build_sw > /dev/null && make -s install_sw > /dev/null)
export PKG_CONFIG_PATH="$work/own/lib/pkgconfig" LD_LIBRARY_PATH="$work/own/lib"
fetch https://curl.se/download/curl-8.24.0.tar.xz \
    fc2186817a3966cc99567da5d7284bcd5ed0538d654a634f666ebeeeebe4b174 "$work/curl"
(cd "$work/curl" && ./configure --prefix="$work/own" --libdir="$work/own/lib" \
    --with-openssl="$work/own" --with-ca-bundle=/etc/ssl/certs/ca-certificates.crt --enable-websockets \
    --disable-static --disable-docs > /dev/null &&
    make -s -j"$(nproc)" > /dev/null && make -s install > /dev/null)

make linux
install -m755 build/werk "$lib/werk"

# Everything but the C library, the graphics driver's side and Wayland comes along. So does
# Gnumeric with its plugins, which calculates Workbook's formulas and draws its charts.
gnumeric=$(find /usr/lib -path '*/gnumeric/*/plugins' -type d | head -1)
goffice=$(find /usr/lib -path '*/goffice/*.*.*/plugins' -type d | head -1)
test -n "$gnumeric"
test -n "$goffice"
cp -r "$gnumeric" "$lib/plugins/gnumeric"
cp -r "$goffice" "$lib/plugins/goffice"
find "$lib/werk" "$lib/plugins" -type f \( -name '*.so' -o -name werk \) -exec ldd {} + > "$work/needs"
awk '$2 == "=>" && $3 ~ /^\// { print $1, $3 }' "$work/needs" | sort -u | while read -r name path; do
    case $name in
        libc.so.* | libm.so.* | libdl.so.* | libpthread.so.* | librt.so.* | libresolv.so.*) continue ;;
        libEGL.so.* | libGLESv2.so.* | libGLdispatch.so.* | libwayland-client.so.*) continue ;;
    esac
    [ -e "$lib/lib/$name" ] || cp -L "$path" "$lib/lib/$name"
done
# The path in the program also counts for the libraries and plugins it loads, and unlike
# LD_LIBRARY_PATH it doesn't reach the programs that Werkzeug opens.
find "$lib/lib" "$lib/plugins" -type f -name '*.so*' -exec patchelf --remove-rpath {} +
patchelf --force-rpath --set-rpath '$ORIGIN/lib' "$lib/werk"
if env -u LD_LIBRARY_PATH ldd "$lib/werk" | grep 'not found'; then exit 1; fi
mkdir "$lib/schemas"
cp /usr/share/glib-2.0/schemas/org.gnome.gnumeric*.gschema.xml "$lib/schemas/"
glib-compile-schemas "$lib/schemas"
# GTK tells a PNG by the system's list of file types, and quits when it finds none.
mkdir -p "$lib/share/mime"
cp /usr/share/mime/mime.cache "$lib/share/mime/"

cat > "$prefix/bin/werk" <<'SH'
#!/bin/sh
set -eu
app=$(dirname "$(readlink -f "$0")")/../lib/werk
unset ZIRAN_INSTALLED_APP
export GNUMERIC_PLUGIN_PATH="$app/plugins/gnumeric:$app/plugins/goffice"
export GSETTINGS_SCHEMA_DIR="$app/schemas${GSETTINGS_SCHEMA_DIR:+:$GSETTINGS_SCHEMA_DIR}"
export XDG_DATA_DIRS="${XDG_DATA_DIRS:-/usr/local/share:/usr/share}:$app/share"
exec "$app/werk" "$@"
SH
chmod 755 "$prefix/bin/werk"
cp packaging/linux/*.desktop "$prefix/share/applications/"
cp packaging/linux/werk-bundle.xml "$prefix/share/mime/packages/"
cp packaging/linux/xyz.waozi.werk.appdata.xml "$prefix/share/metainfo/"
cp LICENSE README.md "$prefix/share/doc/werk/"
cp packaging/linux/icons/LICENSE-MingCute.txt "$prefix/share/doc/werk/MingCute-LICENSE.txt"
for icon in packaging/linux/icons/*.png packaging/android/res/drawable-nodpi/werkzeug_icon.png; do
    name=$(basename "$icon")
    [ "$name" != werkzeug_icon.png ] || name=werk.png
    install -Dm644 "$icon" "$prefix/share/icons/hicolor/512x512/apps/$name"
done

# The archive runs from any folder: ./werk
name=werk-linux-$deb
mkdir "$work/$name"
cp -r "$prefix/bin" "$prefix/lib" LICENSE README.md "$work/$name/"
cp packaging/android/res/drawable-nodpi/werkzeug_icon.png "$work/$name/icon.png"
ln -s bin/werk "$work/$name/werk"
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
cp packaging/linux/xyz.waozi.werk.desktop "$work/AppDir/"
cp packaging/android/res/drawable-nodpi/werkzeug_icon.png "$work/AppDir/werk.png"
ln -s usr/bin/werk "$work/AppDir/AppRun"
curl -fsSL --retry 3 "https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-$machine.AppImage" -o "$work/appimagetool"
chmod +x "$work/appimagetool"
ARCH=$machine APPIMAGE_EXTRACT_AND_RUN=1 "$work/appimagetool" "$work/AppDir" "$out/werk-$version-$machine.AppImage"
