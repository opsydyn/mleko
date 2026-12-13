# Isolating coverage from blending

The six feedback texels linked to the four outstanding frame-60 outliers sit on the horizontal top edge of an animated red square. This experiment holds the destination RGB, source RGB, alpha settings and sample positions constant across projectM and Mleko. It compares an off-center antialiased outline with a solid, uniform-alpha shape drawn over the same background.

`controls.py` makes 18 importable MilkDrop presets using six backgrounds and three stroke colors. They include the original red and the actual post-fill RGB at each of the six texels. The top edge uses the original square's radius, f32 preset time and moving center at frames 52, 57 and 58. The generator places these three poses on reference capture ticks 30, 60 and 90. Each preset also supplies ten uniform-alpha solid fills and ten horizontal lines nominally centered on a pixel. The alpha controls cover zero, one, analytic coverage rounded to the nearest byte and seven offsets from the analytic coverage. The offsets are in units of 1/255. Solid-fill samples come from the interior of a constant-color triangle. Centered-line samples still exercise the line rasterizer.

| Sample on original red and background | Destination RGB | projectM edge | Mleko edge before | Mleko edge after | Uniform fill at analytic alpha, both engines |
| --- | --- | --- | --- | --- | --- |
| Frame 52 at (556, 4) | 39, 38, 35 | 52, 34, 32 | 53, 34, 32 | 52, 34, 32 | 52, 34, 32 |
| Frame 57 at (564, 12) | 43, 42, 39 | 88, 28, 26 | 87, 28, 26 | 88, 28, 26 | 88, 28, 26 |
| Frame 58 at (584, 13) | 37, 35, 32 | 132, 11, 10 | 133, 11, 10 | 132, 11, 10 | 132, 11, 10 |

Before the change, 30 of 108 off-center line samples and 27 of 1,080 nominally centered line samples differed by one RGB level. All 1,080 non-antialiased solid-fill samples matched exactly. At all six original texels, setting the solid fill to the analytic alpha reproduced projectM's off-center outline on the original background in both engines. Across the full color/background matrix, seven native off-center edges differed from their native analytic-alpha solid-fill counterparts. These observations locate the six source differences in the smooth outline path. They do not establish a universal alpha formula for native lines.

With the production shader, all six original-color edges match their native RGB triples. On all backgrounds and colors, 7 of 108 off-center edges differ by one level. The shader resolves 27 former misses and introduces four one-level differences at former matches. The seven residuals are exactly the samples where the native edge and native analytic-alpha fill disagree. All 1,080 fills still match and the same 27 centered-line samples still differ by one level. Both hardware runs completed all 18 browser tests with zero skipped, failed or flaky.

## Reproduction

Use a disposable Mleko checkout with the pinned dependencies installed, the plain projectM reference executable from `verification/classic`, and the hardware Chrome browser used for ordinary qualification. Set `CHECKOUT`, `REFERENCE`, and `OUT` to absolute paths. `OUT` must be fresh. The browser spec rejects fallback adapters, missing adapters, incomplete imports and unexpected image dimensions.

```sh
cd "$CHECKOUT"
EVIDENCE="$CHECKOUT/verification/classic/tiling-outlines"
python3 "$EVIDENCE/controls.py" "$OUT/presets"
for f in "$OUT"/presets/*.milk; do
  name=$(basename "$f" .milk)
  mkdir -p "$OUT/native/$name"
  MLEKO_TRACE="$OUT/native/$name/signals.f32" "$REFERENCE" "$f" "$OUT/native/$name"
done
cp "$EVIDENCE/matrix.spec.ts" apps/playground/browser/
bun run build
MLEKO_MATRIX="$OUT/presets" bunx playwright test -c apps/playground/playwright.config.ts -g 'outline matrix' --output "$OUT/browser" --reporter=json > "$OUT/browser.json"
python3 "$EVIDENCE/measure.py" "$OUT/presets" "$OUT/native" "$OUT/browser" "$OUT/backgrounds.json"
```

`backgrounds-before.json` and `backgrounds-after.json` hold native and browser RGB triples for every sample. `measure.py` verifies exact agreement on checkpoint, coordinates and background before pairing results. Its three summary lines give sample count, RGB mismatch count and largest absolute single-channel difference respectively. An independent run of the commands above regenerated all 18 native sequences and browser cases from the retained sources. Its final JSON was byte-identical to `backgrounds-after.json` (SHA-256 `c854c89732edb4eccf6b372bdca7b60560d8a8cd5b2c1659bf6cf6c1a937ab80`).
