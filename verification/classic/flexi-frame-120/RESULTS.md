# Flexi's frame-120 feedback and blur

For *Flexi - gold plated maelstrom of chaos*, the incoming feedback already differs at 3.545% of pixels. The untreated warp output differs at 3.673%, the post-overlay main texture at 3.657%, and the final composite at 5.726%. Here a pixel differs when any RGB channel differs by more than 16 levels. The existing final-image limit is 3%.

The composite uses spatial differences in the green channel of current blur level 1 to offset its main-texture lookup. Replacing that blur texture alone removes all final pixels above 16, even with Widmo's original post-overlay texture. Replacing only the post-overlay texture leaves 5.721% above 16. This identifies the current blur input as the main route by which existing differences affect the final picture on this frame.

| Native textures supplied only on frame 120 | Final mean absolute RGB error | Final pixels over 16 |
| --- | ---: | ---: |
| None | 2.63396 | 5.72578% |
| Incoming feedback only | 0.32216 | 0.11875% |
| Previous-frame blur levels 1 and 3 only | 2.67330 | 5.87148% |
| Incoming feedback and both previous blurs | 0.00666 | 0.00195% |
| Warp output | 0.00412 | 0.00078% |
| Post-overlay main texture | 2.53312 | 5.72148% |
| Current blur level 1 | 0.14361 | 0% |
| Both composite inputs (post-overlay main and current blur 1) | 0.00226 | 0% |

With incoming feedback and both previous blurs matched, Widmo's warp output has mean RGB error 0.00015 and no pixels above 16. With the warp output matched, the engines produce identical post-overlay RGB and current blur 1 differs by only 0.00019 levels on average. Together these observations point upstream of the frame-120 warp. They also explain why making the composite's blur input exact works without establishing a defect in the blur algorithm. The substitutions are independent interventions on one frame. Their effects do not add.

The origin of the earlier history error is still open. The native driver again reported an unloadable texture on unit zero during the run. The warning lacks a frame number. A bounded next experiment is to capture the first draw and its actual sampler bindings, replace frame-1 history only, and replay through frame 120 to measure its downstream effect before changing sampling behavior.

## Evidence and reproduction

The two independent runs on Apple M4 Pro gave identical measurements for all eight conditions. Native and Widmo untouched images reproduced the [previous final references](../mixed-vector-product/RESULTS.md) pixel-for-pixel. All 16 hardware Chrome cases passed their capture assertions, including RGBA readback of every injected texture. Full-image metrics cover all 640 × 400 pixels and exclude alpha. Auxiliary textures are measured at their original dimensions. [Stage and final measurements for every replay](metrics.json)

1. Use Widmo revision `b3d79e7`, projectM 4.1.3 and the original preset with SHA-256 `555b7dd6d235ea9c80ca2a60af3e71263c57b93ea23dcb4a61bedc9b7b188d8b`. Follow the [peak capture build](../acid-angel-peaks/RESULTS.md#reproduce), including its native patch. Run [native-probe.py](native-probe.py) with the extracted libprojectM root before compiling. Run the standard native reference for the original with WIDMO_STAGES pointing to an existing output directory, WIDMO_TRACE to its signals file and WIDMO_TEXTURE_DIR to Widmo's assets. The probe captures incoming feedback and prior blur levels 1 and 3 before the warp, then warp output, post-overlay main and current blur levels before presentation.
2. Apply the [peak browser patch](../acid-angel-peaks/browser.patch) in a separate disposable checkout. From that checkout run [browser-probe.py](browser-probe.py), then `bun run build`. Set WIDMO_STAGE_PRESET to the absolute original preset filename and WIDMO_NATIVE_DIR to the native output directory. Run `bunx playwright test -c apps/playground/playwright.config.ts peak.spec --output "$browser_output"`. Each case uses a fresh page with manual frame stepping, synthetic audio and normal feedback on frames 1–119.
3. In the instrumented checkout run `bun verification/native/peak-stages.ts "$native_output" "$browser_output" "$measurement_output"` with an existing measurement directory. Repeat into fresh directories and compare metrics.json. The native reference completed 120 frames and emitted its previously recorded GL 0x500 initialization/readback messages in addition to the unit-zero warning.

The [frame-1 history replay](../flexi-first-replay/RESULTS.md) records the first warp sampler bindings and follows a single history substitution across 120 frames.
