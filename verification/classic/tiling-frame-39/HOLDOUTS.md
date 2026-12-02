# Warp transform and attachment holdouts

ProjectM and Widmo evaluated 825 vertices on frames 19, 23 and 33 in both landscape (640 × 400) and portrait (400 × 640). The two holdout presets combine off-center rotation, translation, unequal X/Y stretch, zoom exponent and warp. The second additionally changes rotation, zoom, translation and stretch with per-pixel EEL. Both holdouts reduced mean UV error on both layouts. Their largest shipping error was 0.000153 texel. The number of exactly matching axis values is shown out of 4,950 per case. These are vertex comparisons. [All counts, errors, fixture sources and SHA-256 hashes](integration-review.json)

| Holdout | Size | Exact before | Exact after |
| --- | --- | ---: | ---: |
| Off-center transform | 640 × 400 | 2,181 | 2,976 |
| Off-center transform | 400 × 640 | 1,955 | 2,977 |
| Per-pixel transform | 640 × 400 | 2,454 | 2,660 |
| Per-pixel transform | 400 × 640 | 1,904 | 2,719 |

**Existing EEL limitation.** The third preset assigns 0.25 to the per-pixel variable `rad`. ProjectM uses the original mesh radius for the GPU zoom exponent even when EEL writes to that variable. Widmo reads the updated EEL value in both the baseline and shipping renderers. The largest error was about 3.67 texels on both. A scan of the 552 pinned originals found no direct per-pixel assignments to `rad`. This case remains a separate compatibility gap.

**Resource lifetime.** In hardware Chrome on Apple Metal, a gradient showed the intended orientation at odd sizes of 641 × 397 and 401 × 639. The two history textures and intermediate stayed at three live textures through 120 unchanged frames. Zero-size layout stopped advancement and allocation. Resizing replaced all three textures. Rejecting a shader with the wrong return type preserved the active renderer. Reset and preset replacement both returned to three live textures. Closing the scope released all 12 texture allocations, all four buffers, one device and the canvas configuration. [Reproducible browser check](holdout-lifecycle.spec.js)

## Reproduce

Use two disposable checkouts with dependencies installed. Set `prior` to revision `184c5a1`, `shipping` to the checked implementation, `native` to the instrumented executable built with `warp-vertex.patch` in the [native procedure](NATIVE.md), and `out` to a fresh absolute directory. The diagnostic validates the unique vertex grids and reports exact counts and errors for both axes. The optional arguments to `export-mesh.ts` select width and height.

```sh
ev="$shipping/verification/classic/tiling-frame-39"
mkdir -p "$prior/verification/classic/tiling-frame-39"
cp "$ev/export-mesh.ts" "$prior/verification/classic/tiling-frame-39/"
python3 "$ev/check-holdouts.py" "$out" "$native" "$prior" "$shipping" > "$out-vertices.json"
cd "$shipping"
cp "$ev/holdout-lifecycle.spec.js" apps/playground/browser/
bun run build
WIDMO_HOLDOUT_DIR="$out" bunx playwright test -c apps/playground/playwright.config.ts holdout-lifecycle.spec.js
```

The generated `$out-vertices.json` corresponds to `transforms` in the [receipt](integration-review.json). The browser writes `$out/lifecycle.json`. The attachment test asserts counts and orientation tolerances directly.
