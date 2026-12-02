# Native frame-60 isolation

Use the pinned macOS reference build and original collection from the [collection instructions](../RESULTS.md#reproduce-the-collection-run-on-macos). In the standard build, after `verification/native/instrument.py` and before compiling, apply the following two probes to the extracted libprojectM source. Run the commands from the Widmo checkout.

```sh
patch -d "$src" -p1 < verification/classic/acid-angel-peaks/native.patch
python3 verification/classic/tiling-the-tube/native-probe.py "$src"
```

With the resulting reference executable, run the original in three fresh processes. Supply an empty output directory. Each process uses the standard stereo fixture and a fixed 60 Hz clock.

```sh
preset="$presets/Milkdrop-Original/martin - tiling the tube.milk"
mkdir -p "$output/native" "$output/native-warp" "$output/native-main"
export WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets"
capture() {
  WIDMO_TRACE="$1/signals.f32" WIDMO_STAGES="$1" "$native" "$preset" "$1"
}
WIDMO_Q_TRACE="$output/native/values.csv" capture "$output/native"
WIDMO_COMPOSITE_MAIN_RGBA="$output/native/60-warp.rgba" capture "$output/native-warp"
WIDMO_COMPOSITE_MAIN_RGBA="$output/native/60-overlay.rgba" capture "$output/native-main"
cmp "$output/native/60-warp.rgba" "$output/native-warp/60-injected.rgba"
cmp "$output/native/60-overlay.rgba" "$output/native-main/60-injected.rgba"
cmp "$output/native/60.ppm" "$output/native-main/60.ppm"
cmp "$output/native/59-blur1.rgba" "$output/native/60-prior1.rgba"
for pass in native-warp native-main; do
  for file in 60-feedback.rgba 60-warp.rgba 60-overlay.rgba 60-blur1.rgba uniforms.tsv signals.f32; do
    cmp "$output/native/$file" "$output/$pass/$file" || exit 1
  done
done
```

The probe reads the 640 × 400 RGBA8 texture after warp and before blur or overlays, then reads the composite's post-overlay main and 160 × 100 blur1 inputs before the final draw. Rows are in logical top-down order. In the two injection runs it uploads the selected capture directly to the composite main texture and reads it back before drawing. Each run uses the original sampler, auxiliary texture and per-frame registers.

All three runs reproduced the pre-injection textures, signal trace and uniforms byte-for-byte. Reinjecting the post-overlay main reproduced the ordinary final PPM byte-for-byte. The canonical frame-60 RGB also matched all 768,000 bytes of the [previous native reference](../shader-polar/tiling-native-60.png). Reinjecting pre-overlay warp changed frame 60. The other four final checkpoints stayed byte-identical across all three processes. The harness logged GL 0x500 at startup/readback and one unloadable-sampler warning in each run. [Input and output hashes](native-controls.json) · [Native time, band inputs and selected Q registers, all 120 frames](native-registers.csv)
