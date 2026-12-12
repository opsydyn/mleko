# Mleko · Independent display strength

| Field | Finding |
|---|---|
| result | complete |
| claim | A smooth reference image plus 25% of the retained fine detail keeps the preset's recursive decay while reducing excessive contrast. |
| evidence | [Scene measurements](study.json), [reference hashes](history.json), [fine hashes](retained.json), [full-frame measurements](full.json), [image crops](crops.png), [Authentic verification](parity.json) |
| remaining uncertainty | One Apple Metal adapter and Chrome, synthetic audio and short clips. Full-frame sequences cover two scenes. Visual preference remains open. |
| next | Review Flower and Work with Lines of Code at 4K before deciding whether to keep the option. |

12 December 2026 · [ADR-0014](../../docs/adr/0014-resolution-independent-rendering.md). Approved reference `a447336`. Previous experiment `26b25ae`.

## Try it

In Player, load a programmable preset at 3840×2160 with `?profile=enhanced&scale=reference&feedback=balanced`. Select `feedback=fine` for the earlier full-strength image or remove the feedback parameter to restore the approved grid. The new branch requires an exact doubling of both reference dimensions. The six 720p, 1080p and 1440p controls reproduced their original preview hashes.

The [Player](../../apps/playground/src/first-light.ts) selects the mode. The [render graph](../../packages/widmo/src/legacy.ts) runs the same native warp and retains its full-strength history. The [display stage](../../packages/widmo/src/legacy-gpu.ts) adds 25% of the fine pixel's deviation from its reference texel to a bilinear base. The shader limits only the added correction to the available headroom. It runs before the preset composite and reuses the consumed foreground texture. This costs a full-screen pass. Extra colour storage over the approved reference remains 189.84 MiB at 4K, excluding depth and driver overhead.

The [browser test](../../apps/playground/browser/enhanced.spec.ts) uses the previous [single-frame pulse](../mleko-band/pulse.milk). Before implementation the balanced URL fell back to a flat image with zero contrast instead of 34.425 on the first manual step. Check for 153 × display gain × 0.9ⁿ within two code values on steps 1, 2 and 3. Verify the flat channel and mean, then resize to 1440p and back to 4K. Stale fine detail should disappear while the underlying decay continues.

## Comparison

Use the [original score and native controls](../mleko-scale/RESULTS.md) and the [full fine study](../mleko-band/RESULTS.md). The retained projectM 4.1.8 data includes its previously documented zero-texture warning. Each scene has 480 manual steps and 120 sampled images on a 320×180 grid. Across 20 presets, compare 4K to each renderer's 1080p value. Both experiments use the approved 1080p baseline because the extra path is inactive there. Gaps are mean absolute changes across resolutions. They measure consistency, without judging visual quality.

| Renderer | Brightness gap | Motion gap | Horizontal contrast gap | Near-black / 2,400 |
|---|---:|---:|---:|---:|
| projectM 4.1.8 | 3.332 | 2.456 | 1.935 | 297 |
| Approved reference | 0.103 | 0.141 | 0.201 | 174 |
| Full fine | 0.565 | 0.921 | 1.421 | 173 |
| Balanced | 0.149 | 0.189 | 0.279 | 174 |

All 20 4K streams changed. Sampled mean RGB moved from 50.084 to 50.112 on a 0–255 scale. The largest scene shift was Flower at +0.712. Work with Lines of Code gained 0.387 horizontal contrast against +6.02 at full strength. All four modes have 11 identical adjacent sample pairs. Preview sampling cannot detect physical frame repeats.

## Timing

Fresh reference and balanced runs alternate order by scene. Each manual step waits for GPU completion. Exclude 30 warmups and retain 120 steps per case. Across 20 scenes at 4K, median scene p95 rose from 6.6 to 7.3 ms, worst p95 from 10.3 to 11.7 ms and maximum step from 10.8 to 12.9 ms. No measured step exceeded 16.67 ms in either set of 2,400. Fractal Jellyfish rose from 5.3 to 9.3 ms. Single runs include scheduling noise.

In separate one-minute runs, [Flower](live-8.json) and [Strangely Dynamic World](live-17.json) each recorded 3,603 browser submission intervals with a maximum of 16.8 ms. Neither reproduced a 33 ms submission gap. These checks use repeated fixture PCM and measure browser submission timing only. Physical display intervals and speaker latency remain outside this comparison.

## Retained signal and visible detail

The reference readback hashes both 1920×1080 half-float textures on frames 1, 30, 120, 240 and 480 of chapters 02, 03 and 09. All 30 hashes match the approved grid. A separate instrumented check reads the 3840×2160 half-float fine texture on those frames for the same three scenes plus 11. All 20 hashes match the full-strength mode in this build.

For each of the two previous contrast outliers, measure every pixel on each of the 120 sampled frames. Each frame in [full.json](full.json) gives four colour means grouped by even and odd columns and rows, mean absolute horizontal channel difference and pixel count with any channel at 255. The table averages those frames. The reference uses the approved bundle. Full and balanced use different parameters on the same new bundle.

| Scene | Mode | Mean RGB | Contrast | Saturated pixels per frame |
|---|---|---:|---:|---:|
| 09 Flower | Reference | 47.013 | 7.134 | 16,394 |
| 09 Flower | Full | 54.804 | 14.643 | 42,465 |
| 09 Flower | Balanced | 47.721 | 8.084 | 18,221 |
| 11 Work with Lines of Code | Reference | 161.657 | 3.476 | 719,690 |
| 11 Work with Lines of Code | Full | 161.626 | 10.360 | 1,084,288 |
| 11 Work with Lines of Code | Balanced | 161.621 | 4.319 | 721,528 |

The [lossless comparison](crops.png) shows reference, full and balanced left to right. Rows are 512×288 centre samples of Liquid Beats, The Drain to Heaven and Flower at frames 349, 437 and 453. The middle crop is dark in all modes. In [crop metrics](crops.json), hashes and contrast also include native-grid Enhanced first. Flower's error from native-grid Enhanced falls from 30.42 to 22.37, still above the reference's 21.55. Liquid Beats shows a similar trade-off with 36.89, 35.80 and 35.67 respectively. Native-grid Enhanced has its own feedback dynamics. More contrast alone cannot establish a closer reconstruction.

## Reproduction

Serve the approved main build on 127.0.0.1 port 48769 and this production build on 48768. The [probe](probes_balanced.py) pins both bundle hashes. Use the [reference inputs](../mleko-scale/RESULTS.md) with a fresh OUT containing manifest.json and music.f32, the preset root PACK, the reference capture directory GRID and the [full-strength study](../mleko-band/RESULTS.md) capture directory BAND. Run timing separately from readbacks and encoding.

```sh
d=verification/mleko-balanced
python3 "$d/study.py" "$OUT" "$PACK"
python3 "$d/history.py" "$OUT" "$PACK"
python3 "$d/live.py" "$OUT" "$PACK"
python3 "$d/retained.py" "$OUT" "$PACK"
python3 "$d/full.py" "$OUT" "$PACK"
python3 "$d/crops.py" "$OUT" "$GRID" "$BAND"
python3 "$d/reels.py" "$GRID" "$BAND" "$OUT" "$OUT/viewer"
cp "$OUT/crops.png" "$OUT/viewer/"
python3 "$d/summary.py" "$OUT"
```

Run summary.py without arguments to verify the committed results. Replay [Authentic separately](../shared-rows-4.1.8/RESULTS.md). The local viewer combines hash-checked 320×180 previews from the three studies at 15 fps. Only the left and right timings were paired in this study. The encoded reel has 2,400 frames and audio over 160 seconds. Chrome playback and chapter selection passed. MP4 SHA-256 is `5fec1a675aa5e5fdf5a5f412cf118dab545bb9157970815d203397956f752d11`. Raw recordings and the movie stay outside Git.

## Verification

Production build, typecheck, lint, formatting, dead-code, all 21 archived checksums and 33 focused Chrome tests passed. The isolated unit suite passed 1,348 tests with nine skipped. All 552 Authentic presets passed against the retained projectM 4.1.8 controls with 2,760 unchanged browser images and no changed comparison rows. The new mode covers the 20-preset study. Existing bundle size and dependency-ignore notices remain.

**Needs visual review.** Keep balanced mode opt-in on the worktree. Review chapters 09 and 11 at native size for texture, noise and highlights. The additional memory and higher contrast warrant a preference check before promotion.
