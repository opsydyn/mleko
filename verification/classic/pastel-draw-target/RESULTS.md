# Pastel Primer startup draw target

The nine frame-1 RGB differences were in the over-black comparison. projectM 4.1.3 drew all four thick-wave copies into the window backbuffer on that frame. The earlier control compared them with a texture-oriented draw. Reading the actual draw target and using its orientation produced byte-identical RGBA at every pixel after each draw, including all nine original coordinates. [Per-pixel colors and blend results](nine-pixels.json)

## Where the comparison first diverged

On Apple M4 Pro at 640 × 400, projectM reported draw framebuffer 0 on frame 1 and framebuffer 7 on frame 2. The native probe bound that draw framebuffer for reading and selected GL_BACK for the window or GL_COLOR_ATTACHMENT0 for the texture. Both frames used source-alpha additive blending. The fixture records target identity separately from the run-specific framebuffer number.

| Frame-1 cumulative draw | RGB pixels different with texture orientation | Over 16 levels | RGBA pixels different with window orientation |
| --- | ---: | ---: | ---: |
| First copy | 3 | 0 | 0 |
| Second copy | 8 | 4 | 0 |
| Third copy | 9 | 6 | 0 |
| Fourth copy | 9 | 5 | 0 |

Of the nine final discrepancies, the first appeared at (342,198) on copy 0. At that pixel the native unblended RGBA was (128, 12, 0, 26). The accumulated RGBA was (52, 4, 0, 255), which the window-oriented replay reproduced. The previous texture-oriented comparison returned (65, 5, 0, 255). Four first appeared on copy 1, three on copy 2 and one on copy 3. Counts in the table include transient discrepancies. [Native draw states and full attachment digests](captures.json)

## Color, blending and feedback

For each native target we replayed the captured submitted vertices in their original order. Four controls isolated coverage (constant white, blending disabled), interpolated RGBA (vertex colors, blending disabled), each source-alpha additive draw over black, and all four draws accumulated over black. All 32 full-image RGBA hashes matched projectM exactly. Forcing window orientation on frame 2 produced 16 RGB differences after the fourth copy. The matching orientation follows the bound target.

Blur texture allocation in projectM happens before the blur pass saves its draw binding. On the initial allocation this leaves the default framebuffer bound. Independently reading the actual history attachment during ordinary playback showed the same SHA-256 before and after wave 0 on frame 1. Frame 2 wrote to history and changed its digest. Widmo already masks the overlay contribution when the blur target is reallocated. The playground regression loads two translucent waves over a colored background, with and without blur, and checks which colors reach the first two presented frames. [Upload-path regression](../../../apps/playground/browser/programmable.spec.ts) · [Hardware color and blend regression](../../../apps/playground/browser/pastel-draw-target.spec.ts)

## Ordinary replay

All 101 thick-custom-line originals were re-imported and replayed at frames 1, 30, 60, 90 and 120 against the pinned projectM references. The 505 checkpoint measurements reproduced the previous ledger byte for byte. The cohort has 97 full matches and four divergences. Across the corpus, 505 renderable originals match, 36 visually diverge and eleven original-byte rejections have verified recovery copies. *Pastel Primer* still passes only frame 1. [Validated ledger](corpus.json) · [Replay summary](checkpoint-summary.json)

## Reproduce

From the Widmo root, build the playground and run both startup controls on a WebGPU-capable browser.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'matches projectM waveform colors and blends|retains thick wave color on the native history target'
```

To recapture the reference, use the pinned projectM 4.1.3 checkout from the native build and run the following before rebuilding the reference library. Set REF to the executable linked to that library and PASTEL to the pinned original file. The capture helper expects a disposable source checkout.

```sh
python3 verification/classic/pastel-draw-target/enable_capture.py "$PROJECTM_SOURCE"
cmake --build "$PROJECTM_BUILD"
cmake --install "$PROJECTM_BUILD"
for mode in white replace single normal; do
  mkdir -p "$OUT/$mode"
  WIDMO_WAVE_MODE="$mode" WIDMO_WAVE_CAPTURE="$OUT/$mode" \
    WIDMO_TRACE="$OUT/$mode/signals" WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" \
    "$REF" "$PASTEL" "$OUT/$mode"
done
```

Each output contains the native row-order RGBA attachment and interleaved float32 XY/RGBA vertices for each copy. The compressed browser fixture concatenates vertices in frame order, then copy order.
