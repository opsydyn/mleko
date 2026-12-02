# Where Acid Angel first diverges

Frame 1 first differs at the outer border. With projectM feedback supplied, Widmo matches native RGB through warp, custom waveform and basic waveform. After the border, 24,960 of 256,000 pixels differ (9.75%). The maximum channel difference is exactly 16 levels and the mean absolute RGB error is 1.04. A strict “over 16” threshold misses the entire first-frame difference. The native pre-composite texture is black. Capturing the native color attachment immediately after the border produced identical bytes to the flipped pre-composite readback on frames 1 and 2. The preset disables darken-center and all custom shapes.

Frame 2 introduces a second discrepancy. With either native feedback or the native warp output supplied, the custom waveform changes 17 pixels relative to projectM, with a maximum difference of 255. The preset enables one custom waveform, drawn as a smoothed, thick additive line. Supplying exact warp output isolates this discrepancy to the custom waveform stage. The measurements do not distinguish differing vertices from line coverage, interpolation or blending.

| Measurement over frames 1–46 | Result |
| --- | ---: |
| Warp with matched feedback, frames with any RGB difference | 44 of 46 |
| Largest warp channel difference with matched feedback | 1 level |
| Custom waveform with matched warp, frames with pixels over 16 | 29 of 46 |
| Largest custom waveform changed-pixel count with matched warp | 20 pixels |
| Post-overlay texture with matched warp, frames with any RGB difference | 30 of 46 |

The first-frame border has the greatest single-frame mean error in the scan. The custom waveform accounts for the first full-intensity discrepancy and recurs. Neither measurement apportions the accumulated error in the original final images at frames 47 and 48. The next experiment is to replace only the frame-1 post-border history, resume ordinary feedback, and compare the resulting peak frames with the untouched sequence. That measures how much of the downstream failure a startup correction could recover.

## Evidence and reproduction

[Per-frame measurements](metrics.json) contain all 480 stage comparisons, including frames 47 and 48 for continuity with the [peak-frame investigation](../acid-angel-peaks/RESULTS.md). Each record gives the input replaced, stage, number of RGB-different pixels, number with any channel difference strictly above 16, largest channel difference, and mean absolute channel difference in 8-bit levels. RGB metrics exclude alpha. Every upload was compared byte-for-byte including alpha.

1. Use Widmo revision `721c5ad`, the Acid Angel file identified by SHA-256 `81654bb9a443cdb571201a87ebe1c2970bf49591a54593757cd4fb3eed871255`, and the [native reference build](../../native/build.sh). Apply [native.patch](native.patch) after the standard instrumentation and before building projectM. Run the reference as described in the [peak-frame instructions](../acid-angel-peaks/RESULTS.md#reproduce), with an empty native output directory.
2. Apply [browser.patch](browser.patch) to a separate clean checkout at the same revision, then run `bun run build`. Set `WIDMO_STAGE_PRESET` to the absolute preset path, `WIDMO_NATIVE_DIR` to the native output directory, and `WIDMO_MODES=feedback,warp`. Run `bunx playwright test -c apps/playground/playwright.config.ts peak.spec --output "$browser_output"` with an available preview port. Each case writes five measurement files. The probe is armed before import because import draws frame 1. Each case uses a fresh Chrome page, normal history before the selected frame, and exactly one texture replacement.
3. Compare both engines at 640 × 400 with a manual clock, deterministic audio and hardware rendering. All 96 browser cases passed on Apple M4 Pro. A second native process reproduced all 240 original stage captures byte-for-byte. The native harness logged GL 0x500 at engine creation and before its first default-framebuffer readback. Both processes completed 120 frames. These results measure intermediate textures for one preset on this hardware.

The [single frame-1 border replacement](../acid-angel-startup/RESULTS.md) measures the downstream effect at both peak frames.
