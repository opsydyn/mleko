# Independent warp mesh geometry checks

The production importer supplied the warp shader, uniforms and per-pixel storage for each fixture. A diagnostic point draw called that shader's vertex calculation once for each of the 825 grid points. Chrome wrote its UVs into an RGBA32F texture; each became the center of one diagnostic pixel. The readback used a hardware WebGPU adapter on Apple M4 Pro. Native transform feedback recorded projectM's original submitted vertices. The six synthetic native stream SHA-256 values matched the previous [holdout receipt](../tiling-frame-39/integration-review.json).

| Fixture and size | Previous CPU coordinates exactly matching native | Current GPU coordinates exactly matching native | Current maximum error in texels |
| --- | ---: | ---: | ---: |
| Off-center affine, 640 × 400 | 2,976 / 4,950 | 3,399 / 4,950 | 0.0000763 |
| Off-center affine, 400 × 640 | 2,977 / 4,950 | 3,503 / 4,950 | 0.0000763 |
| Per-pixel transform, 640 × 400 | 2,660 / 4,950 | 2,798 / 4,950 | 0.0001145 |
| Per-pixel transform, 400 × 640 | 2,719 / 4,950 | 2,901 / 4,950 | 0.0000954 |

The fixtures combine off-center rotation, translation, unequal stretch, radius-dependent zoom exponent and warp. The second also varies rotation, zoom, translation and stretch with EEL at each vertex. Each case covers frames 19, 23 and 33. A separate control setting per-pixel EEL `rad=0.25` reproduced the existing radius discrepancy. Its largest error was 3.6683 texels in landscape and 3.2248 in portrait. ProjectM uses its original mesh radius for the zoom exponent. Widmo uses the value available after EEL execution. [All measurements](holdout-vertices.json)

For the original `tiling the tube`, measured at 640 × 400, all 1,650 coordinates matched at frames 19 and 33. Exactly one differed at each of frames 23, 50 and 96. The largest error in these five meshes was 0.00002385 texel.

## Reproduce

Use the native float harness, environment, original preset and output directory from the [native procedure](NATIVE.md). Set `repo` to the shipping Widmo checkout with dependencies installed. Start with fresh holdout output. The command below generates the same six native streams and verifies their hashes against the earlier measurements.

```sh
dir="$repo/verification/classic/tiling-frame-120"
hold="$out/mesh-holdouts"
python3 -c 'from pathlib import Path; import runpy,sys; runpy.run_path(sys.argv[1])["fixtures"](Path(sys.argv[2]))' "$repo/verification/classic/tiling-frame-39/check-holdouts.py" "$hold"
for name in affine per-pixel write-rad; do
  for layout in landscape portrait; do
    dest="$hold/$name-$layout"
    mkdir "$dest"
    width=640 height=400
    set --
    if [ "$layout" = portrait ]; then width=400 height=640; set -- --portrait; fi
    for f in 19 23 33; do
      WIDMO_VERTEX_OUTPUTS="$dest" WIDMO_PROBE_FRAME="$f" WIDMO_TRACE="$dest/signals.f32" "$float_reference" "$hold/$name.milk" "$dest" "$@"
    done
    bun "$dir/holdout-inputs.mjs" "$repo" "$hold/$name.milk" "$dest" "$width" "$height"
  done
done
mkdir "$hold/original"
bun "$dir/holdout-inputs.mjs" "$repo" "$preset" "$hold/original" 640 400
node "$dir/holdout-points.mjs" "$repo" "$hold"
python3 "$dir/holdout-errors.py" "$hold" "$repo/verification/classic" > "$out/holdout-vertices.json"
cmp "$dir/holdout-vertices.json" "$out/holdout-vertices.json"
```
