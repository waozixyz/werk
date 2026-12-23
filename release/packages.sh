#!/bin/sh
# System packages that the SDK and Werkzeug need on Ubuntu 24.04, plus the ones given.
set -eu
sudo apt-get update -qq
sudo apt-get install -y -qq --no-install-recommends build-essential clang cmake pkg-config \
    libtool autoconf automake libsqlite3-dev libxml2-dev libx11-dev libxss-dev libgtk-3-dev \
    libxft-dev libxrandr-dev libpango1.0-dev libcairo2-dev libpng-dev libwebp-dev libavif-dev \
    libegl-dev libgles-dev libssl-dev libgdk-pixbuf-2.0-dev python3-pil "$@"
