# Acid Angel's thick custom waveform

At 640 × 400, projectM draws the four thick waveform copies with offsets derived from viewport width on both axes. Mleko uses viewport height for the vertical offset. In pixels this gives projectM a 0.3125-pixel downward shift and Mleko a 0.5-pixel shift on the third and fourth copies. GPU vertex inspection measured a maximum Y discrepancy of 0.187552 pixels. RGBA matched at every vertex. The source of the offset is CustomWaveform::Draw in the pinned native release and geometryStage in Mleko's legacy-gpu.ts.

All three conditions use the same projectM warp pixels. The table counts pixels with any RGB difference in the history texture immediately after drawing the custom waveform. Each image contains 256,000 pixels.

| Input to the WebGPU line draw | Frame 4 | Frame 5 | Frame 6 | Frame 7 | Frame 8 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Mleko vertices and offsets | 13 | 15 | 20 | 15 | 16 |
| Mleko vertices with width-based vertical offset | 0 | 0 | 0 | 0 | 0 |
| All four native vertex arrays | 0 | 0 | 0 | 0 | 0 |

Every differing pixel in the ordinary draw exceeded 16 RGB levels. The largest channel difference reached 255 in every frame. Changing only the offset left subpixel floating-point differences below 0.00005 pixels in Y and eliminated all observed RGB error. Feeding the four native arrays directly to WebGPU eliminated vertex differences as well. The existing WebGPU line rasterizer reproduced the native post-waveform image for all five matched-input draws.

The experiment isolates one draw on each frame. The production renderer and the measured full-sequence result of [103 of 120 frames](../acid-angel-border-fix/RESULTS.md) remain at the previously verified revision. Apply the width-based vertical offset specifically to thick custom waveforms, retain the basic waveform placement, and compare all 120 frames under uninterrupted feedback. A non-square regression fixture can expose the error that a square viewport would hide.

## Verification and reproduction

1. Use standalone Mleko revision `d8278f4`, projectM 4.1.3 and the Acid Angel original with SHA-256 `81654bb9a443cdb571201a87ebe1c2970bf49591a54593757cd4fb3eed871255`. Follow the [early-stage capture build](../acid-angel-early/RESULTS.md#evidence-and-reproduction). After its native patch, apply [native-probe.py](native-probe.py) to the extracted libprojectM root, then compile. Run the native reference with MLEKO_STAGES, MLEKO_TRACE and MLEKO_TEXTURE_DIR as in the earlier procedure. The capture reads the final arrays immediately before each glBufferSubData. It applies the native orthographic projection's Y sign to express positions in clip space.
2. In a disposable Mleko checkout apply the [early browser patch](../acid-angel-early/browser.patch), then run [browser-probe.py](browser-probe.py) from that checkout. Copy [wave.spec.ts](wave.spec.ts) to apps/playground/browser. Run `bun run build` and set MLEKO_STAGE_PRESET and MLEKO_NATIVE_DIR to the absolute preset and capture paths. Run `bunx playwright test -c apps/playground/playwright.config.ts wave.spec --repeat-each=2`.
3. The probe uses the same vertex function and storage inputs in the line draw and a separate readback pass. The latter writes clip position and RGBA to an RGBA32Float texture, covering 31 vertices per strip and all four instances. Each trial verifies the warp replacement byte-for-byte and compares the complete post-waveform RGB image. For native replay the readback also checks exact position and color values. Each target frame starts from fresh playback before the one-frame substitution.

All 30 hardware Chrome trials passed on Apple M4 Pro. Both repetitions of each condition produced identical metrics. The native process completed 120 frames and emitted the previously observed GL 0x500 at startup and before its first default-framebuffer readback. The temporary browser probe type-checked. Its inherited graph-session window cast triggers the production lint rule in the disposable checkout. [All stage and vertex measurements](metrics.json)

The [production fix and 120-frame comparison](../acid-angel-wave-fix/RESULTS.md) verify the width-based offset with uninterrupted feedback.
