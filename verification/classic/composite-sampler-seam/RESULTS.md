# Composite main-texture addressing

| Field | Finding |
| --- | --- |
| Result | complete |
| Claim | projectM 4.1.3 uses linear repeat for an unqualified composite main-texture lookup. Mleko now uses that sampler for the same reads. |
| Evidence | The crossed-edge fixture matches every native RGB byte for both preset wrap settings. On *tiling the tube*, giving both composites the same warp and blur reduced frame-60 pixels over tolerance from 15 to zero. [Fixture](fixture.json) · [Frame-60 experiments](frame-60.json) |
| Remaining uncertainty | On ordinary playback the engines still differ at six frame-60 pixels by more than 16 levels. All 120 frames pass. The replay covers one device, resolution, clock and audio fixture. |
| Next | Use the remaining divergent originals and their first failing checkpoints to select another controlled comparison. [Collection ledger](corpus.json) |

## Repeat and clamp at a known edge

The warp shader writes a step in red along X and a step in green along Y. Six composite reads then sample the same texture at points a quarter of a texel outside each edge, inside a uniform region, and inside a fractional transition. The table shows the active channel for the horizontal and vertical edge tests. Linear repeat blends the two opposite edge texels, while point repeat returns the opposite edge texel. [Authored preset](../../fixtures/composite-main-wrap.milk) · [Pixel probes](../../../apps/playground/browser/programmable.spec.ts)

| Composite read | Left or top crossing | Right or bottom crossing |
| --- | ---: | ---: |
| `GetPixel` or `tex2D(sampler_main,…)` | 191 | 64 |
| Explicit filtered repeat (`fw_main`) | 191 | 64 |
| Explicit filtered clamp (`fc_main`) | 0 | 255 |
| Explicit point repeat (`pw_main`) | 255 | 0 |
| Explicit point clamp (`pc_main`) | 0 | 255 |

Switching `bTexWrap` between 0 and 1 produced identical projectM images. Before the fix, Mleko returned clamp values for the two unqualified columns, leaving 56,658 of 256,000 pixels over the 16-level threshold. After the fix, all 72 probes agreed and the complete 640 × 400 images matched projectM byte-for-byte at frames 1, 30, 60, 90 and 120 in both settings. [Before](fixture-before.png) · [After](fixture-after.png) · [Native hashes and measurements](fixture.json)

In the pinned projectM source, `Renderer/TextureManager.cpp` selects linear repeat for the unqualified descriptor and resolves the four named filter/address combinations. `MilkdropPreset/PerPixelMesh.cpp` overrides texture unit zero when drawing the warp mesh. Mleko's programmable composite now selects its existing filtered-repeat sampler only when the translated fragment reads the unqualified main texture. Explicit main samplers and current blur still use their respective bindings. The compiled-stage audit found changes only in screen-stage WGSL. [Implementation](../../../packages/mleko/src/legacy-gpu.ts) · [Binding regressions](../../../packages/mleko/src/legacy.test.ts)

## Tiling the tube

The original reran with its own textures on every frame, using the pinned stereo fixture and a fixed 60 Hz clock on Apple M4 Pro. At frame 60 the corrected stage was also tested with the captured native warp and native blur1 uploaded directly to both composites. The browser verified the input bytes by readback. The corrected output had mean RGB error 0.000212 levels and zero pixels over 16, reproducing the earlier forced-repeat control. Supplying the ordinary native post-overlay main and blur also produced zero over 16, with mean error 0.000224 levels. [Intervention metrics and hashes](frame-60.json) · [Original injection procedure](../tiling-the-tube/NATIVE.md)

| Ordinary checkpoint | Pixels over 16 before | After | Mean RGB error after |
| ---: | ---: | ---: | ---: |
| 1 | 0 | 0 | 0.000020 |
| 30 | 325 | 4 | 0.002616 |
| 60 | 23 | 6 | 0.002004 |
| 90 | 8 | 6 | 0.003230 |
| 120 | 45 | 44 | 0.025600 |

Across 120 corrected frames, the worst mean error was 0.04310 levels and the maximum share of pixels over 16 was 0.065625%, both on frame 39. The collection limits are 3 levels and 3%, with foreground precision and recall each at least 90%. [Every frame before and after](sequence.json) · [Native frame 60](../shader-polar/tiling-native-60.png) · [Corrected frame 60](mleko-60.png)

## Original collection

All 552 preset names, source hashes and import outcomes agreed with the previous ledger. Of the 311 playable originals, 84 had a changed composite that reads unqualified main. All 84 were replayed. The 227 with identical compiled stages and resource descriptors retain their earlier measurements. Among 420 newly measured checkpoints, 286 continued to pass, 124 continued to fail, and ten crossed into tolerance. No checkpoint crossed in the other direction. [Replayed cohort](cohort.json) · [All 552 outcomes](corpus.json)

| New five-checkpoint match | Former first failing frame | Mean RGB error there, before → after |
| --- | ---: | ---: |
| Flexi + bdrv – va ultramix #148 [infinity mix] | 30 | 6.559 → 0.020 |
| Flexi – kaleidoscope template [commented composite shader] | 120 | 5.827 → 0.405 |
| Geiss – Tokamak Plus 4 | 30 | 1.471 → 0.005 |
| Goody – The Thing That Lives Between | 30 | 18.481 → 0.076 |

Fresh runs of the previous renderer reproduced all 20 historical measurements for these four originals. At each preset’s former first failure the native PNG also matched across independent captures. The overall ledger moves from 159 to **163 matches**, with **148 visual divergences** and **241 import errors**. [Independent controls](transition-controls.json)

Type checking, lint, formatting, dead-code checks and 367 unit tests passed. The final hardware suite passed 42 cases, comprising 39 standard cases and three external comparisons for the original and both seam-fixture variants. No case was skipped.

## Reproduction

Follow the [macOS reference build and pinned collection instructions](../RESULTS.md#reproduce-the-collection-run-on-macos) to set `work` and `native`. The standard suite runs the two retained matrix tests. The commands below capture native images for the exact 84 originals and replay them using all four collection criteria. The external suite exits nonzero for the measured divergences. Use a fresh output directory.

```sh
cohort=verification/classic/composite-sampler-seam/cohort.json
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'matches native composite main samplers'
MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" MLEKO_CAPTURE_ONLY=1 \
  bun verification/native/corpus.ts "$native" --scan "$cohort" "$work/presets" > "$work/seam-capture.log"
manifest=$(sed -n 's/^Native comparison manifest //p' "$work/seam-capture.log")
MLEKO_RGB_MASK=1 MLEKO_MILK_CORPUS="$manifest" \
  bunx playwright test -c apps/playground/playwright.config.ts -g 'native comparison' \
  --output "$work/seam-frames" --reporter=json > "$work/seam-browser.json"
python3 verification/native/ledger.py "$cohort" "$work/seam-browser.json" "$work/seam-frames" \
  e03b83e3338d8f1ed6cbcf908c719f249ef24288 > "$work/seam-cohort-results.json"
```

For the original’s complete time series, reproduce the [120-frame replay](../tiling-the-tube/RESULTS.md#reproduction). For direct frame-60 substitution, apply the [diagnostic patch](../tiling-the-tube/browser.patch) in disposable before and after checkouts, then use the [native capture setup](../tiling-the-tube/NATIVE.md) and run the `tube.spec.ts` cases with `MLEKO_MODES=normal,rawComposite,rawRepeat,composite,warp`. The experiments compare the raw-warp interventions with projectM’s corresponding raw-warp intervention and ordinary playback with its ordinary native output.
