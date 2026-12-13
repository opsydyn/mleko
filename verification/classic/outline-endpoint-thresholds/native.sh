#!/bin/sh
set -eu
root=$1
mkdir -p "$root/native"
OUTLINE_SWEEP="$root/vertices.bin" ORB_FRAME=30 MLEKO_TRACE="$root/native/signals" MLEKO_ORB_DRAWS="$root/native" MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" "$REFERENCE" "$EDGE_PRESET" "$root/native" >"$root/native.log" 2>&1
