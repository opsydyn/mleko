# Warp and composite polar coordinates

All 16 originals previously blocked first on `rad` or `ang` advanced. Seven now import and render. All seven exceeded the collection's image tolerances at one or more checkpoints. The other nine reached another import error. The 552-file ledger now holds 157 matched originals, 154 visual divergences and 241 import errors. [Full ledger](corpus.json)

## Native coordinates

Both shaders receive vertex-interpolated radius and angle. In projectM 4.1.3, `PerPixelMesh.cpp` initializes the warp mesh as 32 × 24 uniform cells. With centered coordinates in [−1, 1], each axis is scaled by its viewport dimension divided by the larger dimension. Warp radius is the length of that scaled vector. The center vertex gets angle zero. Signed angles wrap across the negative horizontal axis, and interpolation carries that discontinuity into the adjacent row of cells.

For composite, `FinalComposite.cpp` uses cubic vertex spacing with 30 × 22 visible cells and duplicated center lines. It divides radius by the length of the aspect vector, so corner vertices have radius one. The four center vertices carry angles 5π/4, 7π/4, 3π/4 and π/4 in reading order. On the right horizontal axis the upper cells approach 2π and the lower cells approach zero. Widmo uses this same composite grid when a shader reads both hue and polar coordinates.

## Center, edges and seams

The control encodes radius in red and angle in green. Blue amplifies radial interpolation differences. Frame 1 exposes the warp output and frame 60 exposes composite. The hardware test checks all RGB channels at 14 locations in each of two viewports, 640 × 400 and 400 × 640. Locations include each edge midpoint, two opposite corners, both sides of each angle seam, and pixels around the center vertex. All 56 stage/location comparisons agreed with native projectM to within one level per channel. [Fixture](../../fixtures/shader-polar.milk) · [Pixel expectations](../../../apps/playground/browser/programmable.spec.ts)

| Landscape pixel | Native warp RGB, frame 1 | Native composite RGB, frame 60 |
| --- | --- | --- |
| Center-adjacent (319, 199) | 0, 129, 3 | 1, 155, 2 |
| Center-adjacent (320, 200) | 0, 129, 3 | 1, 27, 2 |
| Top edge (320, 0) | 79, 64, 126 | 135, 191, 29 |
| Left edge (0, 200) | 127, 255, 253 | 216, 127, 99 |
| Above / below left axis (160, 199 / 200) | 64, 247, 253 / 64, 255, 253 | 108, 128, 176 / 108, 127, 176 |
| Above / below right axis (480, 199 / 200) | 64, 127, 2 / 64, 128, 2 | 108, 255, 179 / 108, 0, 179 |

The previous renderer rejected the control on `rad`. The first implementation passed full-image tolerance while producing green 189 at (319, 199), where the native value is 129. Identifying the warp center vertex by its integer mesh index fixed the error. Across the final five full landscape images the maximum difference in any channel was one level. Just 22 pixels differed on frame 1 and 43 on each later checkpoint, out of 256,000 per image. [Full-image measurements](control.json)

## Original replays

The 16 originals use polar coordinates in composite only (10), warp only (4), or both (2). All 552 SHA-256 hashes matched the pinned collection. The 304 previously playable originals produced identical shader stages and retained their earlier measurements. The seven new imports ran for 120 frames on an Apple M4 Pro in hardware Chrome, using the standard 48 kHz stereo fixture at 60 logical frames per second. Each replay measured frames 1, 30, 60, 90 and 120 at 640 × 400. Every preset matched on frame 1. “Pixels over 16” means at least one RGB channel differed by more than 16 levels. The collection limit is 3%. [Thresholds and reference setup](../RESULTS.md)

| Newly playable original | First failing checkpoint | Mean absolute RGB error there | Pixels over 16 there |
| --- | ---: | ---: | ---: |
| Eo.S. + Geiss – sarc c_Phats Zoom Mix Reflecto | 60 | 4.34 | 10.34% |
| Eo.S. – glowsticks v2 03 music shifter edit b (Stahl's Reactive RMX V2i2 - feat. flexi + phat) | 30 | 21.34 | 77.16% |
| Flexi, fishbrain + Martin – witchery | 60 | 4.10 | 11.92% |
| Flexi, fishbrain, Geiss + Martin – tokamak witchery | 60 | 2.73 | 7.51% |
| Goody – Vertigo | 30 | 7.87 | 22.94% |
| martin – starfield sectors | 30 | 34.26 | 82.74% |
| martin – tiling the tube | 60 | 4.61 | 8.89% |

The first replay exposed a WGSL compile error in *tiling the tube*. Its shader clamps an RGB blur sample with scalar bounds. Matching the native compiler's operand widths allowed the original to finish all five checkpoints. It passed frames 1, 30 and 120. These captures show its first failing checkpoint. [Native frame 60](tiling-native-60.png) · [Widmo frame 60](tiling-widmo-60.png)

| Still blocked original | Next importer diagnostic |
| --- | --- |
| Flexi – age of shading chaos | `M_INV_PI_2` |
| Stahlregen & AdamFx + Eo.S + Flexi + Geiss + Phat + Rovastar + Zylot – Fractopia Kaleidoscope | `M_INV_PI_2` |
| martin – Geiss – Psychotic Roulette | `M_INV_PI_2` |
| Stahlregen & Flexi + Geiss + Rovastar + Unchained – Blurred Echoes (reflecto fucukp) | `bass_att` |
| Stahlregen & flexi + Geiss + Rovastar + Shifter – Even More Fractals for Hexcollie (Reflecto Fcukup) | `bass_att` |
| Stahlregen & Flexi + Geiss – Tiger No.5 (Random texture flow) | Unsupported shader declaration (empty declaration) |
| martin – gate to moria | `>` |
| martin – lightning [Goody tunnel artifact tweak] | `texsize_noise_hq` |
| martin – unholy amulet | `tan` |

Type checking, lint, formatting, dead-code checks, 346 unit tests and all 37 standard hardware browser cases passed. The seven external comparisons exited with visual failures and produced all 35 frame measurements. The native captures completed with OpenGL 0x500 warnings. The native renderer also reported using a zero texture for an unloadable binding during the Vertigo and tiling the tube captures. The contribution of those warnings to the differences is unresolved.

## Reproduction

Build the pinned native reference and check out the original collection using the [macOS instructions](../RESULTS.md#reproduce-the-collection-run-on-macos). Run from the Widmo checkout with the same `work` and `native` variables.

```sh
fixture=verification/fixtures/shader-polar.milk
mkdir -p "$work/polar-landscape" "$work/polar-portrait"
WIDMO_TRACE="$work/polar-portrait/signals.f32" "$native" "$fixture" "$work/polar-portrait" --portrait
WIDMO_TRACE="$work/polar-landscape/signals.f32" "$native" "$fixture" "$work/polar-landscape"
WIDMO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$native" "$fixture" > "$work/polar-control.log"
manifest=$(sed -n 's/^Native comparison manifest //p' "$work/polar-control.log")
bun run build
WIDMO_RGB_MASK=1 WIDMO_MILK_CORPUS="$manifest" bunx playwright test -c apps/playground/playwright.config.ts \
  -g 'native comparison shader-polar|renders projectM polar mesh coordinates'
python3 verification/native/batch.py "$work/presets" "$native" "$work/polar-originals" \
  --baseline verification/classic/shader-hue/corpus.json \
  --select '^Unsupported shader symbol (rad|ang)$'
```
