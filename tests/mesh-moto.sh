#!/bin/sh
# Build before acquiring the shared phone. The debug app inherits Werkzeug's
# Mesh policy, with none of the unrelated app components or permissions.
set -eu
cd "$(dirname "$0")/.."
umask 077
export ZIRAN_ANDROID_PACKAGE=xyz.waozi.werkzeug.mesh.test
case ${1-} in
  --build-only)
    ZIRAN_DISTRIBUTION=direct ../../ziran/ziran/ziran build tests/mesh-moto.tsx --target zx -o build/mesh-moto.zx
    python3 - <<'PY'
import xml.etree.ElementTree as ET
ns = 'http://schemas.android.com/apk/res/android'
ET.register_namespace('android', ns)
policy = '{' + ns + '}networkSecurityConfig'
config = ET.parse('packaging/android/AndroidManifest.xml').find('application').attrib[policy]
assert config == '@xml/ziran_mesh_network_security'
security = ET.parse('../../ziran/ziran/android/res/' + config[1:] + '.xml')
assert security.find('base-config').get('cleartextTrafficPermitted') == 'false'
[local] = security.findall('domain-config')
assert local.get('cleartextTrafficPermitted') == 'true'
assert {d.text for d in local} == {'localhost', '127.0.0.1', '[::1]'}
assert all(d.tag == 'domain' and d.get('includeSubdomains') == 'false' for d in local)
manifest = ET.parse('../../ziran/ziran/android/ZxManifest.xml')
manifest.find('application').set(policy, config)
manifest.write('build/mesh-moto.xml', encoding='utf-8', xml_declaration=True)
PY
    ZIRAN_ANDROID_ABIS=armeabi-v7a ZIRAN_ANDROID_TARGET_SDK=36 ZIRAN_ANDROID_MANIFEST="$PWD/build/mesh-moto.xml" \
      ../../ziran/ziran/android/build.sh build "$PWD/build/mesh-moto.zx"
    ;;
  --device-only) ;;
  *) echo 'Usage: mesh-moto.sh --build-only|--device-only' >&2; exit 2 ;;
esac
aapt dump badging build/mesh-moto.apk | grep -F "package: name='$ZIRAN_ANDROID_PACKAGE'"
aapt dump xmltree build/mesh-moto.apk AndroidManifest.xml | grep -F 'android:networkSecurityConfig'
unzip -p build/mesh-moto.apk assets/app.zx | cmp - build/mesh-moto.zx
[ "$1" = --device-only ] || exit 0
exec 9>"$HOME/.cache/harmony/moto.lock"
flock -w 600 9
home=$(mktemp -d)
trap 'rm -rf "$home"' EXIT
mkdir "$home/runtime" "$home/files" "$home/sender"
env -i PATH="$PATH" HOME="$home" XDG_DATA_HOME="$home/data" XDG_CONFIG_HOME="$home/config" \
    XDG_CACHE_HOME="$home/cache" ZX_NAMESPACE_ROOT="$home/files" HARMONY_DESKTOP_RECOVERY=0 \
    dbus-run-session -- sh -eu -c '
    exec 8<"$HOME"
    export XDG_RUNTIME_DIR="/proc/$$/fd/8/runtime"
    printf fixture | gnome-keyring-daemon --unlock --components=secrets
    gnome-keyring-daemon --start --components=secrets
    python3 -B tests/mesh-pair.py --moto'
