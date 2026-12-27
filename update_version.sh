#!/bin/sh
set -eu
cd "$(dirname "$0")"
python3 release/version.py update
