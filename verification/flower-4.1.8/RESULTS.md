# Psychotic Flower Gelatine Burst · GPU profile

| Field | Finding |
| --- | --- |
| result | complete |
| claim | Repeated full-screen row copies are the main optimisation candidate on this device. |
| evidence | 22 runs, 180 frames each, with 150 measured after warmup. The 4K GPU median remained above 8 ms even after suppressing the geometry draws while retaining their copies. |
| remaining uncertainty | The diagnostic variants change the output. No shipping speedup or artistic preference was measured. |
| next | Prototype a shared flipped target for consecutive fills and outlines. Preserve draw order and verify stroke coverage before adopting it. |

12 December 2026 · Apple M4 Pro · Chrome 159.0.8154.58 · Authentic · [ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Prior music benchmark](../music-4.1.8/RESULTS.md)

## Where the frame goes

The first runs use the same music and instrumented production build as the earlier comparison. Frame preparation runs through input.fill, including audio, equations and geometry. Encoding includes buffer writes and queue submission. Both are JavaScript elapsed times with 0.1 ms granularity. The GPU interval comes from timestamp-query at the beginning and end of the measured passes. GPU work overlaps the host wait. Total is through queue completion. Query resolve and mapping happen afterwards. Do not add the GPU column to total.

| Scene | Passes | Prepare median ms | Encode median ms | GPU median / p95 ms | Total median / p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cauldron 1080p | 7 | 0.9 | <0.1 | 0.85 / 1.11 | 2.2 / 2.5 |
| Flower 1080p | 145 | 3.0 | 0.2 | 6.42 / 11.80 | 11.3 / 17.6 |
| Cauldron 4K | 7 | 1.1 | 0.1 | 2.88 / 3.93 | 4.8 / 5.6 |
| Flower 4K | 145 | 3.4 | 0.3 | 10.42 / 11.34 | 15.7 / 17.4 |

Separate full-scene runs measured 4K GPU medians of 0.92 ms for passes 0–7 (warp and blur), 10.22 ms for 8–142 (geometry and copies), and 1.18 ms for 143–144 (composite and presentation). These medians come from different executions and need not sum to the first measurement. The 1080p GPU median varied substantially between runs. Clock rates were uncontrolled. The experiment is unsuitable for estimating a resolution scaling factor.

## Diagnostic controls

[Shape generation](../../packages/widmo/src/legacy-geometry.ts) interleaves fills and outlines. Fills here use flipped rows while [outlines](../../packages/widmo/src/legacy-gpu.ts) draw into history. The observed layout has 34 round trips, or 68 full-screen copies per frame. The geometry section contains 67 other passes. We changed only the in-memory benchmark to skip these 67 draws or all 135 passes. The 10 remaining passes still run. Each resolution used full, copies, bypass, bypass, copies, full order.

| GPU median ms, both repetitions | Full | Keep copies only in geometry section | Bypass geometry section |
| --- | ---: | ---: | ---: |
| 1080p | 11.27 / 11.47 | 10.03 / 9.83 | 2.23 / 1.05 |
| 4K | 10.09 / 10.09 | 8.39 / 8.32 | 4.39 / 2.23 |

These are whole-frame GPU intervals. Removing draws changes feedback and downstream shader inputs. The two controls cannot establish an exact saving. A future prototype must keep each fill before its outline and preserve alpha, additive blending, half-open coverage, textured sampling and inactive instance handling. Compare unchanged and candidate frames at both sizes and repeat the 552 gates and live pacing checks.

## Mindblob review

These panels show uncompressed samples from the earlier reels before encoding. Native is left. Widmo is right. Rows show 3 and 7 seconds at 1080p then 3 and 7 seconds at 4K. Each view is sampled at 320×180. This review covers spatial appearance and the earlier motion statistics.

[Glass texture garden mix](5.png) shows similar gold background cells with different fine contours across the expanding centre, especially at 1080p. [Mindblob 2.0](7.png) keeps the same palette and large spiral but the native 1080p sample at seven seconds has more scattered yellow highlights. Neither sample identifies a missing effect. Both native runs logged texture warnings. Leave the visuals unchanged pending full-resolution review.

## Reproduction

Use the earlier music harness's scratch directory D containing manifest.json and music.f32, the original PACK root and an empty OUT directory. Serve the same pinned build on 48768 as documented in that harness. The observer runs in hardware Chrome. Only the verification directory changed.

```sh
set -e
q=verification/flower-4.1.8
for w in 3840 1920; do
  for i in 8 0; do
    node "$q/profile.mjs" "$D" "$PACK" "$i" "$w" 180 > "$OUT/$i-$w.json"
  done
done
for w in 3840 1920; do
  for pair in 8,142 0,7 143,144; do
    RANGE="[$pair]" node "$q/profile.mjs" "$D" "$PACK" 8 "$w" 180 > "$OUT/group-$w-$pair.json"
  done
done
i=0
for w in 3840 1920; do
  for mode in full copies bypass bypass copies full; do
    i=$((i+1))
    MODE=$mode node "$q/profile.mjs" "$D" "$PACK" 8 "$w" 180 > "$OUT/compare-$w-$i-$mode.json"
  done
done
python3 "$q/report.py" "$OUT"
```

Run `python3 verification/flower-4.1.8/report.py verification/flower-4.1.8/raw` to check the archived results. Raw columns are preparation, encoding through submit, wait, total, GPU interval in milliseconds and pass count. Layout at frame 31 records stage index, target, source, vertices and depth flag. Group filenames specify inclusive timestamp endpoints. All 22 records passed validation and 21 historical checksums matched.

**Recommendation — needs follow-up.** Benchmark the proposed optimisation separately. No production code or public contract changed.
