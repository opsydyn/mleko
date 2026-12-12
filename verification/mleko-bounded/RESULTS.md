# Mleko Enhanced · bounded warp feedback

| Field | Finding |
| --- | --- |
| result | complete |
| claim | Bounding the warp restored the four problem presets while retaining sub-byte precision. Two of the 20 presets missed the 4K p95 target. |
| evidence | [Measurements](measurements.json), [Authentic corpus](parity.json), [browser tests](../../apps/playground/browser/enhanced.spec.ts), [previous study](../mleko-enhanced/RESULTS.md) |
| remaining uncertainty | One M4 Pro, one score, eight seconds per capture, sampled previews and no independent visual preference review. |
| next | Investigate 4K headroom in chapters 09 and 18. Keep Enhanced opt-in. |

12 December 2026 · [ADR-0013](../../docs/adr/0013-enhanced-milkdrop-rendering.md) · base `7d37f26`.

## Colour and motion

The Player passes the requested range through importMilk and programmableMilk. Only Enhanced requests a bounded warp. The image stage limits the final warp colour to [0, 1] before the half-float write. This covers authored and fallback warp shaders in the programmable graph. It leaves the composite, additive overlay blending, audio, DJ, Rack and Authentic defaults alone.

A two-frame Chrome test first wrote red −0.25, green 1.25 and blue 0.25. The second step added 0.5, −0.5 and 0.25. Before the change it produced RGB (64, 191, 128). The corrected build produced (128, 128, 128). The separate 100-step ramp retained at least 24 visible red levels in Enhanced and stayed black in Authentic. This demonstrates finer accumulation on a synthetic fixture. Visual preference still needs review.

Mean RGB across 120 samples per case on a 0–255 scale. Each cell shows Authentic / original Enhanced / bounded Enhanced.

| Chapter | 1080p | 4K |
|---|---:|---:|
|07 · Pogo-cubes remix|44.85 / 9.06 / 44.85|43.42 / 8.56 / 43.45|
|08 · Mindblob 2.0|88.99 / 147.70 / 88.27|88.15 / 138.85 / 88.31|
|10 · Pogo-cubes|47.37 / 0.63 / 51.19|38.28 / 0.63 / 39.89|
|19 · Shader mix|69.84 / 12.84 / 70.32|55.63 / 8.22 / 55.25|

At both sizes chapter 10 fell from 108 near-black samples to one. Chapter 19's identical adjacent pairs fell from 62 at 1080p and 36 at 4K to zero. Across the 20 presets, near-black samples (mean RGB below 1) fell from 370 to 174 at 1080p and 588 to 297 at 4K. Identical pairs fell from 76 and 51 to 11 each. Both counts matched Authentic for every case. No new collapses surfaced under those measures. The images still differ. In chapter 08 at 4K, mean absolute change between adjacent samples rose from 19.03 in Authentic to 23.77 in bounded Enhanced.

## Timing

Median and maximum of the 20 preset p95s. Each preset has 120 timed steps after 30 warmup steps. The harness waits for completion without pixel readback. The first three columns in the viewer use retained results. Native projectM 4.1.8 used glFinish, Chrome used onSubmittedWorkDone. The bounded run used Chrome 159.0.8154.58 on Apple Metal with hardware WebGPU. Separate runs and different waits limit timing comparisons.

| Renderer | 1080p median / max | 4K median / max | 4K steps over 16.67 ms |
|---|---:|---:|---:|
|projectM 4.1.8|2.82 / 9.55 ms|4.81 / 10.26 ms|0|
|Authentic|5.85 / 9.10 ms|9.05 / 16.20 ms|0|
|Enhanced before|6.00 / 8.80 ms|10.15 / 15.40 ms|0|
|Enhanced bounded|5.80 / 8.00 ms|11.70 / 17.60 ms|41 of 2,400|

All 2,400 bounded 1080p steps met the budget. At 4K chapter 09 (Psychotic Flower Gelatine Burst) recorded 27 late steps with 17.60 ms p95 and chapter 18 (Strangely Dynamic World) recorded 14 with 17.10 ms p95.

### Paired 4K follow-up

For each miss, eight fresh Chrome processes alternated the clamp in balanced blocks (on/off/off/on, off/on/on/off). The control bypassed only the clamp in the served bundle. These diagnostic repeats leave the original benchmark intact.

| Chapter | Median p95 off → on | Runs above 16.67 ms off → on |
|---|---:|---:|
|[09 · Flower](repeat-9.json)|17.40 → 15.55 ms|3/4 → 2/4|
|[18 · Strangely Dynamic World](repeat-18.json)|14.05 → 15.25 ms|1/4 → 1/4|

Both presets missed with both settings. The direction of the median change differs between them. These short runs do not establish a consistent timing penalty from the clamp.

On the browser scheduler with repeating score blocks, chapter 09 averaged 60 Hz in each 30-second replay. [1080p](live-1920.json) recorded 1,803 intervals and [4K](live-3840.json) recorded 1,802. Each had one gap above 25 ms, peaking at 33.4 and 33.3 ms respectively. These are document timeline stamps on submission. They cannot establish physical frame delivery, audio latency or long-term drift.

## Reproduction

Use a fresh O directory and the original PACK, native MUSIC outputs and previous three-way study scratch directory PREVIOUS. The [earlier study](../mleko-enhanced/RESULTS.md) documents these inputs. Serve the production build with `bun run preview --host 127.0.0.1 --port 48768 --strictPort`. The runner pins the entry bundle SHA-256 and injects the same 120 BPM stereo score at the synthetic PCM site. Run hardware workloads serially.

```sh
z=verification/mleko-bounded
python3 "$z/run.py" "$O" "$PACK" "$MUSIC" focus
python3 "$z/run.py" "$O" "$PACK" "$MUSIC" rest
python3 "$z/repeat.py" "$O" "$PACK"
python3 "$z/reels.py" "$PREVIOUS" "$O" "$O/viewer"
python3 "$z/summary.py"
```

The last command reads the committed measurements offline. The viewer verifies the RGB hashes for the four streams and encodes two local 160-second reels with the same score. Each chapter covers 480 steps at 60 Hz sampled at 15 fps and 320×180 per view. Review live output for full-resolution gradients and pacing. Raw recordings and generated movies remain outside Git.

## Checks and recommendation

Replayed the [six-group Authentic procedure](../shared-rows-4.1.8/RESULTS.md) through verify.py with retained projectM 4.1.8 inputs. All 552 passed. All 2,760 browser hashes and ledger rows were unchanged. Only Authentic ran the full corpus. All 21 historical checksums passed.

The production build, typecheck, lint, formatting and dead-code checks passed with existing chunk-size and unused ignore notices. The unit suite passed 1,338 with nine skipped. All 17 enhanced and fidelity browser tests passed. Tested the local viewer in Chrome, including playback, navigation and resolution switching. Chapter 10 visibly regained its coloured trails. No independent preference review or physical display capture was performed.

**Recommendation — hold** default promotion pending 4K performance work and visual review.
