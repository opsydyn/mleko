#!/bin/sh
set -eu
root=$1
mkdir -p "$root/native"
OUTLINE_SWEEP="$root/vertices.bin" ORB_FRAME=30 WIDMO_TRACE="$root/native/signals" WIDMO_ORB_DRAWS="$root/native" WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" "$REFERENCE" "$EDGE_PRESET" "$root/native" >"$root/native.log" 2>&1
