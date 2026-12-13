# Mleko Enhanced · blur precision

| Field | Finding |
|---|---|
| result | complete |
| claim | Faint colour survives all three blur levels. Both 4K pacing checks stayed below 17 ms, but one 1080p preset changed substantially. |
| evidence | [Gradient](ramp.png), [timing baseline](baseline.jsonl), [new measurements](measurements.json), [Authentic corpus](parity.json) |
| remaining uncertainty | One M4 Pro, one score, eight seconds per preset and sampled previews. A visual preference has not been established. |
| next | Review chapter 03 at both sizes before merging. Keep Enhanced opt-in. |

12 December 2026 · [ADR-0013](../../docs/adr/0013-enhanced-milkdrop-rendering.md) · baseline `64635d5`.

## Precision

The [blur stage](../../packages/mleko/src/legacy-gpu.ts) requests RGBA16Float for both axes of each active Enhanced blur level. Samples remain normalised even when a preset narrows its range. The Effect graph uses the stage format at pipeline compilation and attachment allocation. Previous-frame feedback, blur weights, dimensions and presentation stay unchanged. This costs up to 11.13 MiB of additional texture payload at 4K with all three levels active.

[The diagnostic](blur-ramp.milk) supplies a 0–0.001 horizontal ramp. It reads levels 1, 2 and 3 into red, green and blue and multiplies by 800 in the composite to reveal precision loss. The [stacked capture](ramp.png) shows the original Enhanced above and the candidate below. The test counts distinct 8-bit values per channel on the centre row of a 640×400 canvas. This is an amplified synthetic probe.

The [recorded level counts](ramp.json) went from 1 / 1 / 1 to 203 / 199 / 191. Authentic remained black. A raw sampler test with a restricted range verifies the clamp independently of GetBlur1 decoding.

## Preset review

[Previous frames](../mleko-4k/measurements.json) are retained from the earlier fixed-step Enhanced study. The intervening [pacing change](../mleko-temporal/RESULTS.md) affects live scheduling. It leaves manual steps alone. Each comparison uses the same 480 steps at 60 Hz, with 120 sampled RGB images per case. The 20 presets use the same stereo 120 BPM score at two resolutions.

38 of 40 RGB stream hashes changed. Across 39 cases the absolute change in mean RGB brightness was below 0.5 on a 0–255 scale. No case gained near-black samples (mean RGB below 1) or identical adjacent sample pairs. The counts of near-black samples at 1080p and 4K changed from 174 and 297 to 174 and 289 respectively. Identical adjacent pairs remained at 11 per resolution.

**Review chapter 03, cope – the drain to heaven.** At 1080p its mean brightness rose from 6.91 to 21.95 and its mean absolute change between samples rose from 6.00 to 12.29. At 4K it stayed very dark (0.50 → 0.71 approximately). Its warp uses GetBlur1 to change sampling coordinates, including a fractional power of the red component. Small differences can feed back into later motion. This is a plausible mechanism. The magnitude of the change warrants review against the original appearance.

[Repeated on both builds](repeat.json) at both resolutions. Each of the four new RGB stream hashes matched its respective comparison capture. The 1080p divergence is reproducible.

## Timing

Apple M4 Pro, Chrome 159.0.8154.58, hardware WebGPU. Both timing columns use fresh 150-step runs in separate Chrome processes, alternating build order by preset. Each step includes input evaluation and a queue completion wait, without readback. Discard the first 30 steps and use nearest-rank p95. Results are single runs and are sensitive to machine load.

| Metric | Original Enhanced | High-precision blur |
|---|---:|---:|
|1080p median / worst p95|5.00 / 7.00 ms|5.00 / 7.20 ms|
|4K median / worst p95|9.25 / 13.70 ms|9.75 / 13.00 ms|
|4K Flower p95|12.00 ms|13.00 ms|
|4K Strangely Dynamic World p95|10.50 ms|11.50 ms|
|Steps above 16.67 ms across 4,800|1|0|

The [Flower](live-8.json) and [Strangely Dynamic World](live-17.json) candidate runs used repeating score blocks on the normal browser scheduler at 4K for 60 seconds each. Both peaked at 16.8 ms across 3,602 and 3,603 submission intervals respectively. These measurements cannot establish physical display timing or audio latency.

## Reproduction

Serve the baseline production build on 127.0.0.1 port 48769 and the candidate on 48768. [Pinned probes](probes.py) verify the served JS before injecting PCM into the fixture path. Use the [existing measurement inputs](../mleko-4k/RESULTS.md) with a fresh B containing manifest.json and music.f32, the original preset PACK and native MUSIC directory. PREVIOUS points to the retained 4K study scratch folder with its measurements and RGB streams.

```sh
v=verification/mleko-blur
python3 "$v/study.py" "$B" "$PACK" "$MUSIC"
python3 "$v/recheck.py" "$B" "$PACK"
node "$v/ramp.mjs" "$B"
python3 "$v/summary.py" "$B"
python3 "$v/reels.py" "$PREVIOUS" "$B" "$B/viewer"
cp "$B/ramp.png" "$B/viewer/"
```

Run summary.py without arguments for the committed data. The generator verifies hashes before encoding sampled 320×180 views at 15 fps. Local reels are for motion review. Inspect fine gradients in the lossless diagnostic and live Player. Use the [six-group verification](../shared-rows-4.1.8/RESULTS.md) through verify.py for Authentic.

## Checks

The initial browser fixture included styling at the edge. Fixing its canvas dimensions isolated the ramp. The original Enhanced build then failed the gradient requirement with one distinct level. The new build passed all 21 Enhanced and fidelity browser tests. Unit tests passed 1,346 with nine skipped. Build, typecheck, lint, formatting, dead-code checks and 21 historical checksums passed. Existing chunk-size and unused dependency-ignore notices remain.

All 552 Authentic presets passed with [2,760 unchanged images and no ledger changes](parity.json). Enhanced ran the 20-preset study. The viewer was tested in Chrome for playback, resolution switching and chapter selection. Both local reels passed frame and duration checks. Raw streams and movies remain outside Git.

**Recommendation — needs review.** No default change or merge.
