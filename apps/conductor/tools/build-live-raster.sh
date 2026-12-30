#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
# A standalone module keeps this optional optimization independent of the
# Blood toolchain. Building the supplied player only needs the shipped WASM.
mkdir -p dist
clang --target=wasm32-unknown-unknown -fuse-ld="$(command -v wasm-ld)" -O3 -msimd128 -nostdlib -fno-math-errno \
  -Wl,--no-entry,--strip-all,--export=line,--export=surface,--export=ramp,--export=haze,--export=lens,--export=backdrop,--export=flare,--export=wheel,--export=eye,--export=orb,--export=iris \
  -o dist/live-raster.wasm src/carbon-live-raster.c
