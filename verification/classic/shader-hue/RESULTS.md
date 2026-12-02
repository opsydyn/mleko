# Composite hue across position and time

projectM 4.1.3 exposes hue_shader in its composite shader as the interpolated RGB vertex color. FinalComposite.cpp computes four animated corner colors from sine waves with distinct rates and phases. At each corner it divides RGB by the largest channel and maps the result into [0.5, 1]. It mixes those four colors at each grid vertex, then the GPU interpolates within the triangles. The diagonal direction depends on the quadrant, with a special central cell. The grid concentrates vertices near the center using cubic spacing.

Widmo supplies twelve floats per frame to composites that read hue_shader. The vertex shader draws the 30 × 22 visible cells of the native grid, omitting degenerate cells on the duplicated center lines. Both engines use the existing deterministic clock and zero hue phase offsets for this comparison. Stock projectM randomizes the offsets at preset creation, so a separate stock session can start with a different palette.

## Spatial and temporal control

The [authored fixture](../../fixtures/shader-hue.milk) returns hue_shader directly except for a small upper-left patch that amplifies interpolation errors. Native RGB samples at 640 × 400 show how positions change over 120 frames.

| Pixel | Frame 1 | Frame 60 | Frame 120 |
| --- | --- | --- | --- |
| Top left (0, 0) | 174, 255, 240 | 186, 255, 226 | 204, 255, 213 |
| Top right (639, 0) | 223, 255, 205 | 201, 255, 218 | 185, 255, 233 |
| Bottom left (0, 399) | 211, 244, 255 | 195, 236, 255 | 185, 231, 255 |
| Bottom right (639, 399) | 251, 255, 175 | 255, 247, 184 | 255, 239, 199 |
| Interior (421, 123) | 216, 254, 212 | 208, 251, 217 | 204, 249, 224 |

The retained hardware test also samples (27, 22) and (41, 11) in the amplified patch. At frame 120, direct bilinear blending of the corners gives (114, 212, 30) at (27, 22), while projectM gives (108, 212, 35). Widmo met the one-level tolerance at all seven positions and three frames. Across all five full-frame comparisons, a single pixel on frame 30 exceeded 16 levels in any channel. The other four frames had zero pixels over that threshold. [Full-image measurements](control.json)

## Original collection

All 16 originals whose first import diagnostic was hue_shader use the symbol in their composite stage. Every original imported and completed frames 1, 30, 60, 90 and 120 in hardware Chrome on Apple M4 Pro with the standard synthetic stereo input. Nine passed all four image criteria. Seven diverged.

| Original | First failing checkpoint |
| --- | --- |
| Flexi - fractal jellyfish [moebius mix] | Passed all five |
| Flexi - hue burst | Passed all five |
| Flexi - jellyfish jam | Passed all five |
| Flexi - molten neon fire spirit | 30 |
| Flexi - predator-prey-spirals [stahlregens gelatine finish] | 1 |
| Flexi - reality tunnel | Passed all five |
| Flexi - smashing fractals [acid etching mix] | 1 |
| Flexi - supersonic | Passed all five |
| Geiss - Motion Blur 2 (Stahl's Neon Jelly 2 RMX) | Passed all five |
| Geiss - Tokamak Plus 4 | 30 |
| Stahlregen & Boz + Eo.S + Geiss + Phat + Rovastar + Zylot - Machine Code [Jelly] | 90 |
| Stahlregen & Flexi + Geiss - Liquidity (Dynamic Swirls) | 90 |
| Stahlregen & Geiss + TobiasWolfBoi - Space Gelatin (Color Xplosion) | Passed all five |
| Stahlregen + Flexi - psychotic flower gelatine burst | 1 |
| cope - ferrofluid [Flexis minor remix] | Passed all five |
| fiShbRaiN + Flexi - witchcraft [graffitti attack] | Passed all five |

The [native](hue-burst-native-120.png) and [Widmo](hue-burst-widmo-120.png) captures show Flexi’s hue burst at frame 120. All 552 preset hashes were checked. The 288 previously importable originals generated the same stages and retain their earlier outcomes. The [current ledger](corpus.json) records 157 matched, 147 divergent and 248 import errors. The seven external visual failures made the corpus command exit nonzero. Native captures completed with the previously observed GL 0x500 and unloadable-texture warnings.

Type checking, lint, formatting, dead-code checks, 341 unit tests and all 35 standard hardware browser cases passed. No browser case was skipped.

## Reproduction

Use the [pinned projectM build and collection](../RESULTS.md#reproduce-the-collection-run-on-macos). The fixture output directory must exist.

```sh
WIDMO_TRACE="$fixture_output/signals.f32" "$native" verification/fixtures/shader-hue.milk "$fixture_output"
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'interpolates the native composite hue grid'
python3 verification/native/batch.py "$presets" "$native" "$output" \
  --baseline verification/classic/shader-luminance/corpus.json \
  --select '^Unsupported shader symbol hue_shader$'
```
