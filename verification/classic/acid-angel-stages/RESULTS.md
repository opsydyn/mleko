# Acid Angel feedback, warp and overlays

The large frame-30 discrepancy is already present in the texture entering the warp. Of 101,806 active native foreground pixels, Mleko covers 56.4% within the comparator's neighbourhood tolerance. The warp increases the fraction of pixels over the colour threshold by 0.95 percentage points. That fraction changes by less than 0.01 percentage points across the overlays. These are cumulative texture differences; the figures do not measure each stage’s independent contribution on identical input.

| Frame | Texture | Mean RGB error (0–255) | Pixels over 16 levels | Active pixels, Mleko / native |
| ---: | --- | ---: | ---: | ---: |
| 4 | Feedback entering warp | 0.349 | 0.030% | 404 / 368 |
| 4 | Warp output | 0.322 | 0.053% | 465 / 433 |
| 4 | After overlays | 0.308 | 0.058% | 499 / 466 |
| 30 | Feedback entering warp | 18.989 | 40.249% | 52,448 / 101,806 |
| 30 | Warp output | 19.507 | 41.199% | 54,322 / 104,429 |
| 30 | After overlays | 19.192 | 41.191% | 54,482 / 104,571 |

All three frame-4 captures meet the existing RGB and foreground thresholds. The earlier frame-4 final-output failure involved 11 active Mleko pixels and six native pixels. The small upstream differences measured here and the unmeasured auxiliary blur textures leave its cause open. The two measured frames bound the change in main-texture agreement. Tracing frames 5–29 could locate the first crossing and distinguish a warp discrepancy from one introduced during overlay drawing. [Stage metrics](metrics.json) · [Previous final-output sequence](../sampler-coordinates/sequences.json)

## Captures and controls

Both engines rendered the pinned Acid Angel preset (SHA-256 `81654bb9a443cdb571201a87ebe1c2970bf49591a54593757cd4fb3eed871255`) on the Apple M4 Pro using the standard 640 × 400, 60 Hz synthetic audio run. ProjectM 4.1.3 supplied the previous-frame texture after its flip and motion-vector step, the current framebuffer immediately after mesh warp, and the flipped main texture after overlays. The native probe reverses rows for the unflipped warp attachment only. Mleko copied the previous history texture before the warp render pass, the next history texture immediately after that pass, and the main texture before the screen pass. The PNGs retain the measured RGB channels with opaque alpha.

The asymmetric gradient fixture passed at every stage on both frames. All six comparisons had mean RGB error below 0.001 and zero pixels over 16. Both Acid Angel frame-30 post-overlay PNGs were byte-identical to the independent captures in the [previous trace](../acid-angel-trace/RESULTS.md). [Control metrics](control.json) · [Frame-30 feedback, Mleko](mleko-30-feedback.png) · [Frame-30 feedback, native](native-30-feedback.png)

## Reproduce

Use the [previous reference build and browser setup](../acid-angel-trace/RESULTS.md#reproduction) in clean disposable checkouts, with this directory's [native patch](native.patch) and [browser patch](browser.patch). Set `MLEKO_STAGES` to the native output directory and start a fresh reference process for each preset. The native probe writes six RGBA8 files. Run the browser test with `MLEKO_STAGE_PRESET` pointing to the same preset. Then run the following from Mleko's root, supplying the specific Playwright test directory and an existing measurement directory:

```sh
bun verification/classic/acid-angel-stages/measure.ts "$native_output" "$browser_test_output" "$measurement_output"
```

Repeat with the sampler-coordinates fixture to verify orientation and channel agreement. The probes live in the verification patches and require no changes to the shipped renderer.

The [consecutive-frame trace and same-input replay](../acid-angel-sequence/RESULTS.md) locate the first main-texture threshold crossing at frame 9.
