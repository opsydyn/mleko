# Mleko · Fine feedback

| Field | Finding |
|---|---|
| result | complete |
| claim | A second warp can retain subpixel detail across frames while preserving the reference history. The final image can become considerably brighter and more active. |
| evidence | [20 presets and six controls](study.json), [history and display readbacks](history.json), [native-size crops](crops.png), [strength sweep](flower.json), [Authentic comparison](parity.json) |
| remaining uncertainty | One Apple GPU and Chrome build with synthetic stereo audio. The strength sweep covers Flower alone. A sharper signal may be valuable detail or additional noise. |
| next | Review the 4K output of chapters 09 and 11 before choosing a reconstruction method. |

12 December 2026 · [ADR-0014](../../docs/adr/0014-resolution-independent-rendering.md) · comparison against approved reference `a447336`, following [native foreground](../mleko-geometry/RESULTS.md) at `648ec59`.

## Scope

Try `?profile=enhanced&scale=reference&feedback=fine` on a 3840×2160 canvas with a programmable preset. Remove the final parameter to return to the approved grid. The option runs only at exactly twice the simulation dimensions. The normal simulation supplies the colour of each 2×2 block. A separate native warp reads the previous fine image and replays the foreground. The difference from each block mean is limited by available channel headroom and carried forward at display resolution. The final shader samples this image. Blur, motion vectors, preset input dimensions, equation evaluation and audio remain on the normal path. Three additional 4K half-float targets require 189.84 MiB, including the two used by the earlier geometry prototype.

The [pulse](pulse.milk) emits one frame of alternating red columns, with 0.9 decay and a flat green control. Loading draws the initial frame. The first manual step already includes decay. Correcting the test for that step exposed zero red separation on the approved grid, against a minimum of 126 code values. The experimental build preserved the alternating signal and its mean over three steps. This checks a known frequency and phase.

## Comparison

Use the [original score, preview sampling and native controls](../mleko-scale/RESULTS.md) including the existing projectM zero-texture warning. Each scene runs 480 manual frames. Sample every fourth frame at 320×180. The six smaller candidate controls matched the approved previews exactly. The gaps below average absolute 4K versus 1080p changes over 20 scenes. Use each renderer's own 1080p reference, with the approved grid for both experiments because the branches are inactive there. Smaller values mean more consistency across resolutions. These metrics cannot judge which look a listener prefers.

| Renderer | Mean RGB gap | Motion gap | Horizontal contrast gap | Near-black / 2,400 |
|---|---:|---:|---:|---:|
| projectM 4.1.8 | 3.332 | 2.456 | 1.935 | 297 |
| Approved reference | 0.103 | 0.141 | 0.201 | 174 |
| Native geometry | 0.127 | 0.128 | 0.193 | 174 |
| Fine feedback | 0.565 | 0.921 | 1.421 | 173 |

All 20 4K preview hashes changed. Chapter 09 had the largest changes in brightness (+7.78), motion (+8.04) and contrast (+8.18). Chapter 11 gained 6.02 contrast with almost unchanged mean RGB. All modes showed 11 identical adjacent sample pairs. Preview sampling cannot diagnose physical frame repeats.

The SHA-256 values of both reference textures agreed at frames 1, 30, 120, 240 and 480 in Liquid Beats, The Drain to Heaven and Flower. The [centre crops](crops.png) show these scenes from top to bottom, with native-grid Enhanced, approved reference and fine feedback from left to right. These are 512×288 regions from frames 349, 437 and 453. Chapter 03 has a dark centre. The native-grid image is a visual control with its own feedback dynamics.

## Pacing

Fresh paired runs on both builds alternate order by chapter. Each manual step waits for GPU completion. Exclude 30 warmups and retain 120 timings per scene. Median 4K scene p95 moved from 7.1 to 7.8 ms and worst scene p95 from 10.3 to 11.9 ms. Neither arm exceeded 16.67 ms in 2,400 measured steps. Single runs include scheduling variability.

[Flower](live-8.json) and [Strangely Dynamic World](live-17.json) ran separately for 60 seconds at 4K in visible Chrome with repeating fixture PCM. Both produced 3,603 browser submission intervals with a maximum of 16.8 ms. Neither reproduced the 33 ms gap. Physical scan-out and speaker timing remain unmeasured in this study.

## Flower diagnosis

At frame 453, mean RGB increased from 63.42 to 74.16 and pixels with any channel at 255 increased from 27,158 to 115,132. The [crop measurements](crops.json) show the mean absolute difference from native-grid Enhanced rose from 21.55 to 30.42. The stronger signal did not recreate the native texture.

To check for preview aliasing, repeat the 480-frame run and read every pixel on each of the 120 sampled frames. Each raw frame entry contains four channel means for the four positions in a block, then horizontal contrast and the count of saturated pixels. The [block study](flower.json) varies the residual gain. The [bilinear control](linear.json) substitutes a smooth base for the block colour. The two unmodified production arms are the approved reference and full block gain. Other rows are diagnostic in-browser WGSL substitutions after checking the bundle hash. No timing claims use these runs.

| Base and gain | Mean RGB | Contrast | Mean saturated pixels |
|---|---:|---:|---:|
| Approved | 47.013 | 7.134 | 16,394 |
| Block 100% | 54.804 | 14.643 | 42,465 |
| Block 50% | 53.026 | 11.344 | 31,643 |
| Block 25% | 52.592 | 9.928 | 29,637 |
| Block 0% | 52.456 | 8.635 | 29,041 |
| Bilinear 100% | 51.771 | 12.296 | 30,179 |
| Bilinear 50% | 48.667 | 8.793 | 20,110 |
| Bilinear 25% | 47.657 | 7.786 | 17,759 |
| Bilinear 0% | 47.007 | 7.137 | 16,382 |

The full-strength block phases span 54.73–54.88. The brightness increase survives averaging all pixels. Even at zero gain the block base accounts for about 70% of the shift. The preset computes gradients from neighbouring samples and normalises them before mapping to colour. Repeating a texel changes those gradients. Bilinear reconstruction largely removes this effect at zero gain. Reducing gain in the feedback loop also damps persistent detail on every step. The controls do not qualify those alternatives for release.

## Reproduction

Use the [reference inputs](../mleko-scale/RESULTS.md). Serve approved main on 127.0.0.1 port 48769 and this build on 48768. The [probe](probes_band.py) pins the bundles and injects the shared score. Start with a fresh OUT containing manifest.json and music.f32, the pinned preset directory PACK and the original captures in GRID.

```sh
d=verification/mleko-band
python3 "$d/study.py" "$OUT" "$PACK"
python3 "$d/history.py" "$OUT" "$PACK"
python3 "$d/live.py" "$OUT" "$PACK"
python3 "$d/flower.py" "$OUT" "$PACK"
python3 "$d/linear.py" "$OUT" "$PACK"
python3 "$d/crops.py" "$OUT" "$GRID"
python3 "$d/reels.py" "$GRID" "$OUT" "$OUT/viewer"
cp "$OUT/crops.png" "$OUT/viewer/"
python3 "$d/summary.py" "$OUT"
```

Run summary.py without arguments on the committed results. Use the [Authentic comparison procedure](../shared-rows-4.1.8/RESULTS.md) separately. The local viewer uses 320×180 samples per side and a lossy 15 fps encode. Its 2,400 frames, audio and 160-second duration verified, along with Chrome playback and chapter selection. The movie SHA-256 is `7a9a4c4ac94106c99f9334c4428c7f9241574d87ce49da75bf27642c007d6514`. Raw recordings and the movie stay outside Git.

## Verification

Build, typecheck, lint, formatting, dead-code checks and all 21 archived checksums passed. The unit suite passed 1,348 tests with nine skipped. All 32 focused Chrome tests passed including the resize fallback and pulse. Authentic replay passed all 552 presets with 2,760 unchanged browser images and no changed comparison rows against the retained projectM 4.1.8 controls. The experimental path was measured on 20 presets. The existing bundle size and dependency-ignore notices remain.

**Recommendation — hold.** Preserve the approved reference on main. Evaluate a smooth base with independent display gain so attenuating the visible detail does not erase fine history. Require the pulse to retain its authored decay, then check chapters 09 and 11 for excessive contrast before expanding the test.
