# Acid Angel residual at frames 47 and 48

The feedback entering each warp already carries enough RGB error to explain the peak failure. Replacing only that texture with the native bytes, then letting Mleko execute the warp, blur chain, overlays and composite normally, puts both final images inside tolerance. Supplying native main and all three blur textures immediately before the composite gives exact final RGB at both frames.

| Input supplied by projectM | Frame 47 mean RGB error | Frame 47 pixels over 16 | Frame 48 mean RGB error | Frame 48 pixels over 16 |
| --- | ---: | ---: | ---: | ---: |
| None | 3.818 | 8.343% | 3.082 | 8.354% |
| Incoming warp feedback only | 0.042 | 0.045% | 0.038 | 0.052% |
| Post-overlay main texture only | 1.116 | 4.485% | 1.147 | 4.704% |
| All three blur textures only | 3.112 | 7.927% | 2.507 | 7.939% |
| Post-overlay main and all three blurs | 0 | 0% | 0 | 0% |

For the incoming-feedback replay, the native and Mleko warp outputs differ by less than 0.00005 RGB levels on average at each frame. The three blur outputs still differ by up to 0.056 levels on average. Foreground precision and recall in both final images are 1. Under the original inputs, individual blur substitutions also show that blur 1 affects these outputs most among the blur levels. The shader assigns blur 2 to a component it never subsequently reads. Substituting blur 2 alone leaves the final metrics unchanged.

These comparisons test one draw starting from the original preceding history, not a sustained playback correction. They leave open when earlier frames generated the incoming error and whether feedback grows from repeated small warp, overlay or quantisation differences. The composite reproduces the reference with matched inputs at these two frames.

[Frame 48 in Mleko](mleko-48.png) · [Native frame 48](native-48.png) · [Mleko frame 48 replaying native feedback](mleko-native-feedback-48.png) · [All stage and replay measurements](metrics.json)

## Untouched stage comparison

| Texture at native resolution | Frame 47 mean RGB error | Frame 48 mean RGB error |
| --- | ---: | ---: |
| Incoming feedback, 640 × 400 | 1.018 | 0.881 |
| Warp output, 640 × 400 | 0.901 | 0.757 |
| Main texture after overlays, 640 × 400 | 0.881 | 0.737 |
| Blur 1, 160 × 100 | 0.916 | 0.775 |
| Blur 2, 80 × 52 | 0.872 | 0.722 |
| Blur 3, 32 × 28 | 0.775 | 0.607 |

At both frames the final image is more sensitive to these input differences than the input images themselves. The original Acid Angel composite includes texture-coordinate lookup from blur 1, echo, solarization, divisions and a blur 3 multiplier. The separate input substitutions are counterfactual draws; their effects need not add.

## Verification

Mleko revision `f42cdb9` and native projectM 4.1.3 rendered the pinned original (SHA-256 `81654bb9a443cdb571201a87ebe1c2970bf49591a54593757cd4fb3eed871255`) on Apple M4 Pro at 640 × 400 using manual frame stepping and deterministic synthetic audio. Each replay starts from a fresh browser page and replaces only the selected texture(s) on the target frame. Readback verified every injected RGBA byte. Untouched final images reproduced all five metrics from the [previous 120-frame sequence](../warp-unit-zero/sequence.json) for both frames.

The asymmetric blur-pyramid control reported zero pixels over 16 levels for all its stage and final comparisons. Its widest blur had mean RGB error 0.126 levels. The foreground neighbourhood metric has no interior on the 32-pixel-wide blur texture; use its all-pixel RGB metrics. [Control measurements](control.json)

## Reproduce

1. Follow the [native reference build](../../native/build.sh) through its standard instrumentation, then apply [native.patch](native.patch) from the extracted libprojectM root before compiling. Run the reference in separate processes for Acid Angel and the [blur-pyramid fixture](../../fixtures/blur-pyramid.milk). Set `MLEKO_STAGES` to the native output directory, `MLEKO_ALL_FRAMES=1`, `MLEKO_TRACE` to a separate signals file and `MLEKO_TEXTURE_DIR` to Mleko's assets directory. Supply the preset and existing output directory as the two positional arguments.
2. Apply [browser.patch](browser.patch) to a clean Mleko checkout at the tested revision, then run `bun run build`. Set `MLEKO_STAGE_PRESET` to the absolute preset filename, `MLEKO_NATIVE_DIR` to the matching native output directory, and `MLEKO_MODES=none,feedback,warp,overlay,blurs,all,blur1,blur2,blur3`. Run `bunx playwright test -c apps/playground/playwright.config.ts peak.spec --output "$browser_output"`. For the control, use `MLEKO_MODES=none` and a separate output directory.
3. In the evidence checkout, run `bun verification/native/peak-stages.ts "$native_output" "$browser_output" "$measurement_output"` with an existing measurement directory. The probe uses top-down RGBA8 at the original dimensions, including padded WebGPU transfer rows, and the standard RGB foreground comparator.

The [early-frame replay](../acid-angel-early/RESULTS.md) follows the feedback backwards and isolates the first two draws that introduce fresh differences.
