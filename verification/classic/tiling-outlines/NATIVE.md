# Reading smooth-line coverage before blending

The diagnostic repeats projectM 4.1.3’s actual outline draw with its current segment vertices, shader, viewport and line smoothing. It attaches a separate 640 × 400 RGBA32F renderbuffer, sets vertex alpha to one and disables blending for the additional draw. At each pixel that the line touches, the floating-point alpha channel contains the rasterizer’s effective coverage. Red distinguishes a covered fragment from the untouched clear color. The experiment restores the original framebuffer, blend state and constant vertex color before the next ordinary draw. [Native probe](native-coverage.hpp)

At the six implicated texels, effective alpha ranged from 0.095764 to 0.673553. On frame 57 it varied from 0.328796 to 0.328857 across three neighboring pixels of a horizontal edge. Their stored 8-bit white-on-black coverage was 84 in all three cases. The distance from the original line to the pixel center predicts coverage within 0.08 of one 8-bit level at all six locations. On this GPU, the floating-point readings retain differences below the resolution of the earlier coverage fixture. [Native alpha and geometric predictions](float-coverage.json)

An independent fixture places 256 squares at different horizontal and vertical subpixel positions. At each position the probe samples both sides of one horizontal and one vertical edge. Five runs vary the fractional offset within a 1/256-pixel step. The mean difference between the distance model and native coverage was 0.049, 0.249, 0.488, 0.249 and 0.049 channel levels across the five offsets. A constant rounding bias would give different results. Across the original and the quarter-step fixture, the five ordinary image checkpoints were byte-identical with and without the diagnostic draw. [Phase sweep](phase.milk) · [5,120-sample summaries](float-coverage.json)

## Reproduction

Use the [pinned macOS native reference build](../RESULTS.md#reproduce-the-collection-run-on-macos). In a disposable copy, run the following immediately after the standard `instrument.py` step and before compiling. The probe targets the single-instance original and the authored 256-instance sweep. Each invocation must start a fresh reference process.

```sh
evidence="$PWD/verification/classic/tiling-outlines"
python3 "$evidence/native-coverage.py" "$src"
```

After building, set `native` to that executable and `work` to a fresh directory. Run from the Widmo repository root.

```sh
mkdir -p "$work/original"
export WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets"
preset="$presets/Milkdrop-Original/martin - tiling the tube.milk"
WIDMO_TRACE="$work/original/signals.f32" WIDMO_FLOAT_PROBE=source \
  "$native" "$preset" "$work/original" > "$work/original.log" 2>&1
for fraction in 05 25 50 75 95; do
  mkdir -p "$work/$fraction"
  sed "s/instance+\.25/instance+.$fraction/g" "$evidence/phase.milk" > "$work/phase-$fraction.milk"
  WIDMO_TRACE="$work/$fraction/signals.f32" WIDMO_FLOAT_PROBE=phase \
    "$native" "$work/phase-$fraction.milk" "$work/$fraction" > "$work/$fraction.log" 2>&1
done
python3 "$evidence/coverage-readback.py" "$work/original.log" \
  "$work/05.log" "$work/25.log" "$work/50.log" "$work/75.log" "$work/95.log" > "$work/float-coverage.json"
cmp "$work/float-coverage.json" "$evidence/float-coverage.json"
```
