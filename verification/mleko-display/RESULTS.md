# Mleko Enhanced · presentation-only smoothing

| Field | Finding |
|---|---|
| result | complete |
| claim | The final display filter smooths stepped edges while retaining the brightness of Liquid Beats and The Drain to Heaven. |
| evidence | [Edge image](edges.png), [history](history.json), [baseline](baseline.jsonl), [measurements](measurements.json), [repeat](repeat.json), [timing](timing.json), [Authentic](parity.json) |
| remaining uncertainty | One Apple M4 Pro with Chrome. Eight seconds per preset, one score and two live runs. Strong detail can soften. |
| next | Review the edges, thin lines and trails at native size before promoting this option. |

12 December 2026 · [ADR-0013](../../docs/adr/0013-enhanced-milkdrop-rendering.md) · approved Enhanced baseline `882a419`.

## What changed

The [Player](../../apps/playground/src/first-light.ts) enables `?profile=enhanced&aa=display` explicitly. Remove `&aa=display` to recover approved Enhanced or remove the query to recover Authentic. [The graph](../../packages/webgpu/src/graph-session.ts) uses one extra full-size canvas-format texture and one extra draw. At 4K, logical texture payload falls from the [earlier experiment](../mleko-aa/RESULTS.md)'s 253.13 MiB to 31.64 MiB. Driver residency is unknown. The prior `aa=4` option is retired and its evidence remains at commit `e381842`.

The [shader](../../packages/webgpu/src/display-smoothing.ts) spreads a small amount of colour across high-contrast steps with variation along the edge. The exchange is symmetric in encoded RGB. It preserves channel sums before quantisation. This is a spatial filter. It cannot recover subpixel detail already lost or guarantee temporal stability.

## Edges

[The diagnostic](../mleko-aa/edges.milk) uses point sampling so the composite does not hide aliasing. The original build failed the new test with zero intermediate pixels. The [640×400 comparison](edges.png) shows the approved build on the left and the filtered output on the right. The candidate with the flag omitted reproduced the approved image byte for byte. Authentic ignored the flag.

| [Channel](edges.json) | Pixels at levels 9–246 before → after | Sum before → after | Maximum |
|---|---:|---:|---:|
| Red polygon | 0 → 522 | 3,106,410 → 3,106,410 | 255 → 255 |
| Green wave | 0 → 1,407 | 211,650 → 211,679 | 255 → 255 |

## Method

Use the [approved blur recordings](../mleko-blur/measurements.json) for the left image and retained projectM 4.1.8 captures for reference. The right image uses the candidate. Each scene receives 480 steps at 60 Hz with identical PCM. The preview samples one pixel per grid cell at 320×180 every fourth frame. Mean RGB uses values from 0 to 255. The two local movies are for motion review. Inspect the lossless fixture for native edges.

The separate [history probe](history.py) observes both full-resolution RGBA16Float feedback textures at frames 1, 30, 120, 240 and 480. It verifies the served bundle before exposing the texture pair and adding copy-source usage for readback. It also measures every display pixel at the brightest sampled baseline frame per scene. These reads are outside the timing runs.

Both builds have fresh timings in alternating order by preset. Wait for GPU completion at each step and discard the first 30 of 150 samples. Each reported median summarises 20 per-preset p95 values. The live runs use the normal scheduler with repeating PCM. Document timeline timestamps at GPU submission cannot establish physical display timing, speaker latency or long-term drift.

## Findings

| Preset and size | Approved mean RGB | Earlier 4× | Display smoothing |
|---|---:|---:|---:|
| Liquid Beats · 1080p | 21.56 | 11.51 | 21.56 |
| Liquid Beats · 4K | 10.63 | 4.55 | 10.63 |
| The Drain to Heaven · 1080p | 21.95 | 24.06 | 21.95 |
| The Drain to Heaven · 4K | 0.71 | 0.61 | 0.71 |

The maximum absolute change in mean RGB from approved Enhanced across 40 comparisons was 0.010535 at chapter 11 in 4K. All 40 sampled streams changed hash. At 1080p the total number of near-black samples (mean below 1) moved from 174 to 173. At 4K it stayed at 289. The Drain to Heaven remains very dark at 4K with 97 of 120 near-black samples. Each size retained 11 identical adjacent sample pairs. These counts do not measure dropped frames.

| Size | Median p95 before → after | Worst p95 before → after | Steps over budget per 2,400 |
|---|---:|---:|---:|
| 1080p | 5.0 → 5.2 ms | 7.2 → 7.4 ms | 0 → 0 |
| 4K | 9.1 → 8.25 ms | 12.6 → 16.5 ms | 0 → 2 |

The first 4K [Flower](live-8.json) timing run reached 16.5 ms p95 with two late steps at 16.7 and 16.8 ms. [Strangely Dynamic World](live-17.json) reached 8.0 ms p95. The candidates ran on the live 4K scheduler for 60 seconds each, with 3,602 and 3,603 intervals respectively. Both peaked at 16.8 ms with no 25 ms or longer gaps. Single-run timing variation precludes a speedup claim.

## Feedback verification

All 40 full-size feedback texture comparisons matched byte for byte at the sampled checkpoints (two presets × two sizes × five frames × two history textures). The eight [repeat captures](repeat.json) reproduced their original preview hashes.

| Full-size display sample | Mean RGB before → after | Pixels with a channel at 255 before → after |
|---|---:|---:|
| Liquid Beats · 1080p · frame 349 | 62.23616 → 62.23618 | 120,213 → 119,007 |
| Liquid Beats · 4K · frame 237 | 59.48185 → 59.48189 | 280,463 → 275,418 |
| The Drain to Heaven · 1080p · frame 437 | 56.06271 → 56.06226 | 164,916 → 159,286 |
| The Drain to Heaven · 4K · frame 381 | 2.48061 → 2.48053 | 6,507 → 4,996 |

Each sampled display frame retained a peak of 255. Fewer pixels reach the peak, especially on the dark 4K scene. The filter redistributes local brightness. Unchanged mean RGB alone does not establish identical perceived intensity.

## Reproduction

Serve production builds of approved Enhanced on 127.0.0.1 port 48769 and this candidate on 48768. [Probes](probes.py) pin the JS hashes. Use the [prior setup](../mleko-aa/RESULTS.md) with a fresh OUT containing manifest.json and music.f32, the original PACK and native MUSIC inputs and the retained BLUR directory of RGB streams and measurements.

```sh
r=verification/mleko-display
node "$r/edges.mjs" "$OUT"
python3 "$r/study.py" "$OUT" "$PACK" "$MUSIC"
python3 "$r/recheck.py" "$OUT" "$PACK"
python3 "$r/history.py" "$OUT" "$PACK"
python3 "$r/timing.py" "$OUT" "$PACK" 9
python3 "$r/summary.py" "$OUT"
python3 "$r/reels.py" "$BLUR" "$OUT" "$OUT/viewer"
cp "$OUT/edges.png" "$OUT/viewer/"
```

Run summary.py without arguments to inspect committed metrics. Use the [six-group comparison](../shared-rows-4.1.8/RESULTS.md) and verify.py to reproduce the Authentic check. The script checks each input and reference image before comparing saved browser hashes and ledger rows. Local movies and raw RGB streams remain outside Git.

## Checks

In four [alternating 4K Flower pairs](timing.json), approved p95 ranged from 6.8 to 7.6 ms and filtered p95 from 7.9 to 8.5 ms. Median p95 rose from 7.2 to 8.25 ms. No late steps occurred in the 480 repeats per build. The initial two misses remain in the first study.

All 552 Authentic presets passed with 2,760 unchanged images and zero changed comparison rows. Enhanced measurements cover the 20-preset study and focused fixtures. Build, typecheck, lint, formatting, dead-code analysis and 21 historical checksums passed. Unit tests passed 1,346 with nine skipped. All 24 focused Chrome tests passed including resize and restore. Existing chunk-size and unused dependency-ignore notices remain. Both local movies passed input hash, frame count and duration checks. Chrome playback, chapter changes and resolution switching worked.

**Recommendation — needs review.** Keep the filter opt-in. Inspect the native edge comparison and chapter 03 highlights before merging.
