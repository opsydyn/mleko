# Effect of the first border on Acid Angel playback

Replacing the frame-1 post-border history once brought both later peak frames inside Mleko's existing image tolerances. The mean absolute RGB error fell by 94.5% at frame 47 and 91.8% at frame 48. Prioritize the first-frame discrepancy before tuning the custom waveform for this preset.

| Frame | Untouched mean RGB error | Corrected mean RGB error | Untouched pixels over 16 | Corrected pixels over 16 |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0 | 0 | 0% | 0% |
| 2 | 0 | 0 | 0% | 0% |
| 15 | 0.596 | 0.098 | 1.410% | 0.237% |
| 30 | 1.378 | 0.372 | 3.061% | 0.802% |
| 46 | 2.846 | 0.176 | 6.618% | 0.455% |
| 47 | 3.818 | 0.209 | 8.343% | 0.546% |
| 48 | 3.082 | 0.253 | 8.354% | 0.726% |

These are final canvas images at 640 × 400. A pixel counts when any RGB channel differs by more than 16 of 255 levels. The programmable preset test allows up to 3 mean levels and 3% of pixels over 16. The first two final images match the reference even though the [stage captures](../acid-angel-early/RESULTS.md) showed a frame-1 difference in history. The visible effect emerges later as feedback recirculates.

The experiment identifies a priority for implementation. It leaves open why the native first-frame border is black, what portion of the remaining error originates in waveform rasterization, and whether other presets share the startup behavior. A production change should first distinguish evaluated border color from framebuffer or draw initialization with a constant-color border control.

## Reproduction

1. Use standalone Mleko revision `02c2f0c`, projectM 4.1.3 and the [original Acid Angel preset identified by digest](../acid-angel-peaks/RESULTS.md#verification). Follow the [early-frame capture instructions](../acid-angel-early/RESULTS.md#evidence-and-reproduction), using its native patch and setting `MLEKO_ALL_FRAMES=1`. For this experiment only frame 1 needs intermediate textures, so the capture cutoff can be reduced from 48 to 1. The final images come from the standard native reference executable. The frame-1 border and pre-composite RGBA bytes had identical SHA-256 `b25808d9d6d6af751a3bd9905a1f79c1136ff048c0d6adf5c1907895e058daa1`.
2. Apply the [early-frame browser probe](../acid-angel-early/browser.patch) in an isolated checkout. Copy [startup.spec.ts](startup.spec.ts) into `apps/playground/browser/`. Build with `bun run build`. Set `MLEKO_NATIVE_DIR` and `MLEKO_STAGE_PRESET` to the absolute paths of the reference output and preset. Run `bunx playwright test -c apps/playground/playwright.config.ts startup.spec --repeat-each=2 --output "$browser_output"` on an available preview port.
3. Each run starts from a fresh Chrome page. The test verifies hardware rendering, reads back the first-frame history, confirms the intervention byte-for-byte, disarms the probe, then advances the same session through frame 48. The untouched run also verifies its first history differs from the native input. Compare each run's metrics.json with the [recorded metrics](metrics.json).

All four Chrome runs passed on Apple M4 Pro. Repeated runs of each condition gave identical metrics at all seven checkpoints. The untreated peak frames reproduced all five previously recorded metrics exactly. The native harness rendered 120 frames and logged the same GL 0x500 warnings at initialization and before its first default-framebuffer readback as the previous investigation.

The [constant-color controls](../acid-angel-border/RESULTS.md) locate the first-frame difference in native blur allocation and framebuffer binding.
