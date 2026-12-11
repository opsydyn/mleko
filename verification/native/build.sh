#!/bin/bash
set -eu
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
artifact="$work/source.crate"
if [ -n "${PROJECTM_CRATE:-}" ]; then cp "$PROJECTM_CRATE" "$artifact"; else curl -fsSL https://static.crates.io/crates/projectm-sys/projectm-sys-1.2.2.crate -o "$artifact"; fi
echo "25cefe874b73cb8da95def230af489949f0b9e77788e1777eaf345c860d6ca5a  $artifact" | shasum -a 256 -c -
tar -xzf "$artifact" -C "$work"
src="$work/projectm-sys-1.2.2/libprojectM"
python3 verification/native/instrument.py "$src"
if [ "${WIDMO_GAMMA_PROBE:-0}" = 1 ]; then
    patch -d "$src" -p1 < verification/classic/animated-gamma/native.patch
fi
if [ "${WIDMO_FRACTOPIA_PROBE:-0}" = 1 ]; then
    patch -d "$src" -p1 < verification/classic/fractopia-warp/capture.patch
    if [ "${WIDMO_EXPRESSION_PROBE:-0}" = 1 ]; then
        patch -d "$src" -p1 < verification/classic/fractopia-frame4/probe.patch
    fi
fi
if [ "${WIDMO_BLUR_PROBE:-0}" = 1 ]; then
    patch -d "$src" -p1 < verification/classic/deep-blur/capture.patch
    if [ "${WIDMO_BLUR_SOURCE_PROBE:-0}" = 1 ]; then
        patch -d "$src" -p1 < verification/classic/vertigo-blur-quad/source.patch
    fi
fi
if [ "${WIDMO_BINDING_PROBE:-0}" = 1 ]; then
    patch -d "$src" -p1 < verification/classic/texture-bindings/native.patch
fi
if [ -n "${WIDMO_VOLUME_OUTPUT:-}" ]; then
    mkdir -p "$WIDMO_VOLUME_OUTPUT"
    python3 verification/classic/volume-noise/enable-readback.py "$src"
fi
cmake -S "$src" -B "$work/build" -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$work/lib" -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DENABLE_SYSTEM_PROJECTM_EVAL=OFF -DENABLE_PLAYLIST=OFF
cmake --build "$work/build" -j6
cmake --install "$work/build"
clang++ -std=c++17 -Wno-deprecated-declarations -framework AppKit -framework OpenGL -I"$work/lib/include" -L"$work/lib/lib" -Wl,-rpath,"$work/lib/lib" verification/native/reference.mm -lprojectM-4 -o "$work/reference"
out="${1:-verification/reference}"
capture="$work/capture"
mkdir -p "$out" "$capture"
WIDMO_TRACE="$capture/signals.f32" "$work/reference" verification/fixtures/first-light.milk "$capture"
cp "$capture/signals.f32" "$out/signals.f32"
for ppm in "$capture"/*.ppm; do
    name=$(basename "$ppm" .ppm)
    sips -s format png "$ppm" --out "$out/$name.png"
    rm "$ppm"
done
echo "Reference executable: $work/reference"
