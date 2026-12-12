# Mleko · floating-point feedback experiment

12 December 2026 · [ADR-0013](../../docs/adr/0013-enhanced-milkdrop-rendering.md) · base `2d9f5fb`

| Field | Finding |
| --- | --- |
| result | Experiment complete. Hold promotion. |
| claim | Higher precision preserves tiny increments. Some existing MilkDrop presets lose most of their visible output. Keep Authentic as the default. |
| evidence | [Corpus](parity.json), [Authentic](authentic/measurements.json), [Enhanced](enhanced/measurements.json), [browser test](../../apps/playground/browser/enhanced.spec.ts) |
| remaining uncertainty | One M4 Pro, one synthetic score, eight seconds per case, one timed pass per mode and no blinded preference test. The cause of the dark output needs an isolated test. |
| next | Try clamping warp colour to [0, 1] before storing it in RGBA16Float. Check the ramp and chapters 07, 08, 10 and 19 before repeating the full study. |

## What changed

Player opt-in `?profile=enhanced` moves history, warp and reversed-row colour to RGBA16Float. This removes both the eight-bit rounding and the implicit normalised range limit at those writes. It also changes blending. Presentation, audio and authored preset bytes are unchanged. The default path matched all 552 presets against the retained native 4.1.8 reference at frames 1, 30, 60, 90 and 120. All 2,760 browser PNG hashes and all ledger rows matched the [previous corpus](../frame-60-4.1.8/RESULTS.md). Only Authentic ran the full corpus.

## Timing

Apple M4 Pro, Chrome 159.0.8154.58 with hardware WebGPU. The two Mleko modes ran serially in alternating order per preset. Native projectM 4.1.8 samples and times come from the [earlier music study](../music-4.1.8/RESULTS.md). Browser steps include analysis, submission and waiting for queue completion, with no pixel reads. The native harness uses glFinish. These waits differ. Discard 30 warmup steps from 150, take the nearest-rank p95 per preset and report the median and maximum across 20 presets. Each row has 2,400 measured steps.

| Source | Renderer | Median p95 | Worst p95 | Steps above 16.67 ms |
|---|---|---:|---:|---:|
|1080p|projectM 4.1.8|2.82 ms|9.55 ms|0|
|1080p|Mleko Authentic|5.85 ms|9.10 ms|0|
|1080p|Mleko Enhanced|6.00 ms|8.80 ms|0|
|4K|projectM 4.1.8|4.81 ms|10.26 ms|0|
|4K|Mleko Authentic|9.05 ms|16.20 ms|0|
|4K|Mleko Enhanced|10.15 ms|15.40 ms|0|

In separate 30-second scheduler runs of Psychotic Flower Gelatine Burst, each mode recorded 1,802 intervals averaging 60 Hz, with one interval above 25 ms per run. At 1080p both [Authentic](authentic/live-1920.json) and [Enhanced](enhanced/live-1920.json) peaked at 33.4 ms. At 4K [Authentic](authentic/live-3840.json) reached 33.3 ms and [Enhanced](enhanced/live-3840.json) reached 33.2 ms. Document timeline timestamps at queue submission cannot establish physical frame repeats, long-term drift or speaker-to-display latency.

## Visual review

All 40 new Authentic RGB hashes matched the [previous music run](../shared-rows-4.1.8/measurements.json). Values below are mean RGB on a 0–255 scale over 120 samples, Authentic → Enhanced.

| Chapter | 1080p | 4K | Observation |
|---|---:|---:|---|
| 07 · Pogo-cubes remix | 44.85 → 9.06 | 43.42 → 8.56 | Large loss of horizontal contrast |
| 08 · Mindblob 2.0 | 88.99 → 147.70 | 88.15 → 138.85 | Brighter with less change between samples |
| 10 · Pogo-cubes | 47.37 → 0.63 | 38.28 → 0.63 | Near black in 108/120 Enhanced samples at each size, up from 1/120. Cubes survive while coloured trails disappear. |
| 19 · Shader mix | 69.84 → 12.84 | 55.63 → 8.22 | Identical consecutive sample pairs rose from zero to 62 at 1080p and 36 at 4K |

Across all 2,400 sampled images per mode and resolution, near-black means mean RGB below 1. Counts rose from 174 to 370 at 1080p and 297 to 588 at 4K. Repeated RGB samples describe scene content. They do not measure scheduling. Chapter 10 subtracts from previous colour in the warp shader. Negative feedback surviving storage is a plausible explanation to test. Brightness alone cannot establish preference.

## Reproduction

Build with `bun run build`. The entry bundle SHA-256 was `aef0abf82117bdf5ae3bc7ec330be29577ac6c2c6adbb81c017dc316490125d1`. The fixture harness depends on that exact bundle. Run the [shared-rows corpus instructions](../shared-rows-4.1.8/RESULTS.md) through verify.py, redirecting the verifier output to `$O/parity.json`. Use that fresh output folder, the original PACK and retained MUSIC directory described there. Serve this build on 127.0.0.1 with `bun run preview --host 127.0.0.1 --port 48768 --strictPort`. Keep other browser workloads idle.

```sh
z=verification/mleko-enhanced
python3 "$z/compare.py" "$O" "$PACK" "$MUSIC"
python3 "$z/summary.py" "$O"
python3 "$z/reels.py" "$O" "$O/viewer"
```

For offline review of the committed results run `python3 verification/mleko-enhanced/summary.py`. The original 120 BPM stereo score drives every engine with 480 fixed 60 Hz steps per chapter. The viewer combines three 320×180 sample grids at 15 fps in a single video with the same score. Each of the two local 160-second reels is lossy. Use the JSON for measurements and live playback for motion and fine gradients. The generator verifies each RGB stream against its recorded hash before encoding and checks frame count and audio/video durations afterwards. Raw streams, preset pack and local movies remain outside Git.

## Checks

The original constant-increment probe failed on the baseline (0 instead of 25) and passed after implementation. The final test uses unwarped coordinates to isolate accumulation from spatial feedback. After 100 steps the Authentic ramp stayed black and Enhanced retained at least 24 distinct levels. The enhanced and fidelity suites passed all 16 browser tests. The unit suite passed 1,338 with nine skipped on an isolated rerun after a DJ synthesis timeout during concurrent corpus testing. Build, typecheck, lint, formatting, dead-code analysis and all 21 historical checksums passed. Existing chunk size and ignored dependency notices remain. Chrome playback, preset navigation and resolution switching were checked in the generated viewer.
