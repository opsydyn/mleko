# Flexi first-frame history replay

On Apple M4 Pro, replacing the original Flexi preset’s frame-1 post-overlay history with native projectM’s RGBA bytes produced a small change in final-image metrics on frames 2–4. From frame 5 through frame 120 both runs gave exactly the same aggregate measurements. The existing five-checkpoint result remains 4/5. The first frame with any pixel above 16 levels of RGB error was frame 5 (11 of 256,000 pixels). Frame 107 first crossed the 3% changed-pixel limit (3.10820%). Frame 120 reached 5.72578% in both runs.

Immediately before projectM’s first warp draw, the main sampler was bound to a 640 × 400 texture on unit 0 and noise to a 256 × 256 texture on unit 4. Blur levels 1 and 3 had texture name zero on units 1 and 3. The driver also emitted a unit-zero warning without a draw identifier. That warning alone cannot identify the texture sampled by this draw. See [native trace](native.log).

The frame-1 history readbacks differed at 24 red and 201,727 alpha values. Every supplied history byte was verified. This intervention tests the post-overlay main history only. Prior blur state and other persistent state remain separate hypotheses. The two replays agree in their summary metrics from frame 5, which does not establish identical per-pixel errors. Next compare native and Widmo stage output on frames 4 and 5 at the first 11 over-tolerance pixels.

## Reproduce

Use standalone Widmo revision 1ea2439 and the original identified in the [frame-120 experiment](../flexi-frame-120/RESULTS.md). Follow its native build using the Acid Angel peak patch and this directory’s native-probe.py in place of the Flexi frame-120 probe. Set WIDMO_ALL_FRAMES=1, WIDMO_STAGES, WIDMO_TRACE and WIDMO_TEXTURE_DIR when running the native harness. This emits 120 native PPMs and the first-frame stage textures.

Apply the same Acid Angel peak browser patch in a disposable Widmo checkout. Copy timeline.spec.ts into apps/playground/browser/. Build the playground, set WIDMO_NATIVE_DIR and WIDMO_STAGE_PRESET, and run the two cases with Playwright using the playground config and an explicit output directory. The replay uses a manual clock, synthetic input, a 640 × 400 canvas, a hardware adapter and a fresh session per condition. Only the first-frame injection is armed. Both 120-frame cases passed. Four additional hardware runs reproduced all five checkpoint measurements. [Measurements for both trajectories](metrics.json).

Generate the interactive offline comparison with the following command. Open the resulting HTML in a browser. The divider accepts arrow keys, Home and End. The overlay highlights any pixel where at least one RGB channel differs by more than 16.

```sh
python3 inspect-frame.py "$WIDMO_NATIVE_DIR/120.ppm" "$browser_output/timeline-untouched/120.png" frame-120.html --title 'Flexi · frame 120'
```

The [blur normalization fix](../blur-normalization/RESULTS.md) resolves the 11 frame-5 pixels and brings the entire recorded Flexi sequence within tolerance.
