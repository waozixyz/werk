#!/bin/bash
# Check an extracted Debian package, staged usr tree or unpacked archive, including indirect links.
set -euo pipefail
cd "$1"
if [[ -d usr ]]; then
    cd usr
elif [[ ${PWD##*/} == werk-linux-* || -e werk || -L werk ]]; then
    [[ -x werk && werk -ef bin/werk ]] || exit 1
fi
test -x bin/werk && test -x lib/werk/werk || exit 1
needs=$(env -u LD_LIBRARY_PATH ldd lib/werk/werk)
if grep -Ei 'not found|lib(spreadsheet|goffice|gnumeric|gsf)[.-]' <<< "$needs"; then
    echo 'Missing or obsolete runtime dependency in Werk' >&2
    exit 1
fi
# Match runtime paths only. Workbook can still read .gnumeric documents.
if find lib -print | grep -Ei '/(plugins|schemas|gnumeric|goffice)(/|$)|/(lib(spreadsheet|goffice|gnumeric|gsf)[.-]|org\.gnome\.gnumeric|plugin\.xml$)'; then
    echo 'Obsolete spreadsheet runtime files in Werk' >&2
    exit 1
fi
if grep -Ei 'GNUMERIC_PLUGIN_PATH|GOFFICE_PLUGIN_PATH|GSETTINGS_SCHEMA_DIR' bin/werk; then
    echo 'Obsolete spreadsheet environment in Werk launcher' >&2
    exit 1
fi
