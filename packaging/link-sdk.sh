#!/bin/sh
# The guest images and the host must agree on the current ZX provider ABI.
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")/../../../ziran/ziran" && pwd)
for project in waozi/werkzeug waozi/auth waozi/taskmgr kryon/clock kryon/workbook; do
  cd "$root/../../$project"
  for module in app argon2id bytes camera clipboard color crypto csv device-secret ed25519 embedded-app files formula host http i18n icons image-folders json mesh mldsa44 mui private-storage process qr react scroll spreadsheet storage text theme time ui websocket zip; do
    if grep -q "\"ziran/$module\"" ziran.lock; then
      "$root/ziran" link "ziran/$module" "$root/modules/$module"
    fi
  done
done
cd "$root/../../waozi/werkzeug"
"$root/ziran" link waozi/taskmgr "$root/../../waozi/taskmgr"
