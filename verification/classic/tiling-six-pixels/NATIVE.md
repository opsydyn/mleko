# Native mesh and overlay controls

On the Apple M4 Pro, native projectM 4.1.3 stored 14 of the 25 warp mesh Y coordinates differently from Mleko's earlier double-precision expression. All 25 stored floats match rounding the quotient `row / 24` to binary32 before multiplying by two and subtracting one. The probe reads the first vertex of each row directly after mesh initialization on frame 43. [Native values, differing row indices and SHA-256](native-grid.json)

At the six source texels that account for the other four screen pixels, ordinary projectM and Mleko agree in RGB immediately after the custom shape fill. The custom shape outline then differs by one red level. The basic waveform preserves those values. Native uses OpenGL line smoothing at width one. Mleko draws two triangles per outline segment and attenuates alpha with distance from its centerline. The probes also retain frame-2 and frame-3 samples to identify the earliest natural stage differences separately from the texels implicated at frame 60. [Native and browser samples by draw](overlay-attribution.json) · [Single-texel interventions](BROWSER.md)

A second fixture draws the same moving white outline over black. At (556, 4) on frame 52, projectM returned 24 and Mleko returned 25. On frames 57 and 58, both engines returned 84 and 172 respectively at the tested points. Those two controls leave the contributions from sublevel coverage and color blending unresolved. [Fixture](coverage-fixture.milk) · [Coverage measurements](outline-coverage.json)

## Reproduce

Start in the Mleko checkout. Use the pinned original collection, 640 × 400 reference executable build and standard stereo input described in the [macOS collection run](../RESULTS.md#reproduce-the-collection-run-on-macos). In the native build, after the standard `verification/native/instrument.py` step and before compiling, apply these steps to the extracted libprojectM directory.

```sh
evidence="$PWD/verification/classic"
patch -d "$src" -p1 < "$evidence/acid-angel-peaks/native.patch"
python3 "$evidence/tiling-the-tube/native-probe.py" "$src"
patch -d "$src" -p1 < "$evidence/tiling-six-pixels/native.patch"
```

Set `native` to the resulting executable, `presets` to the pinned collection checkout and `work` to an empty output directory. Use a fresh reference process for each run. The probe writes raw RGBA8 in top-down logical order. Warp, feedback, shape, basic waveform and main textures are 640 × 400. Blur1 is 160 × 100. Frame N's prior blur1 is the preceding frame's blur1. The target has one enabled shape and one shape instance, so each fill probe call corresponds to one frame.

```sh
preset="$presets/Milkdrop-Original/martin - tiling the tube.milk"
dir="$evidence/tiling-six-pixels"
mkdir -p "$work/native" "$work/native-warp" "$work/coverage-native"
export MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets"
MLEKO_STAGES="$work/native" MLEKO_SHAPE_FILL="$work/native" \
  MLEKO_NATIVE_GRID="$work/native/43-grid-y.f32" MLEKO_TRACE="$work/native/signals.f32" \
  "$native" "$preset" "$work/native"
MLEKO_STAGES="$work/native-warp" MLEKO_TRACE="$work/native-warp/signals.f32" \
  MLEKO_COMPOSITE_MAIN_RGBA="$work/native/60-warp.rgba" \
  "$native" "$preset" "$work/native-warp"
cmp "$work/native/60-warp.rgba" "$work/native-warp/60-injected.rgba"
shasum -a 256 "$work/native/43-grid-y.f32"
MLEKO_STAGES="$work/coverage-native" MLEKO_TRACE="$work/coverage-native/signals.f32" \
  "$native" "$dir/coverage-fixture.milk" "$work/coverage-native"
```

The raw mesh is 100 bytes of little-endian float32. The `N-fill.rgba` probe reads the active color draw attachment immediately after the triangle fan. The `N-shapes.rgba` probe runs after the custom shape and its outline. The `N-basic.rgba` probe runs immediately after the basic waveform. The instrumented original reproduced the canonical final PPM on frames 1, 30, 60, 90 and 120.

For the white-outline comparison, use a disposable checkout and copy the spec next to the existing GPU probe. The hardware test writes a JSON record with a fixture digest and coverage samples. The original's five ordinary image checkpoints and the 1–60 stage traces use the separate [browser intervention procedure](BROWSER.md).

```sh
cp "$dir/coverage.spec.ts" apps/playground/browser/coverage.spec.ts
bun run build
MLEKO_COVERAGE_PRESET="$dir/coverage-fixture.milk" MLEKO_COVERAGE_NATIVE="$work/coverage-native" \
  bunx playwright test -c apps/playground/playwright.config.ts -g 'measures smooth outline coverage' \
  --output "$work/coverage-browser"
```
