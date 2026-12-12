# Mleko · Native foreground on stable feedback

| Field | Finding |
|---|---|
| result | complete |
| claim | At 4K the current wave and polygon resolve on the display grid. The two simulation textures agree with the approved reference at every measured checkpoint. |
| evidence | [Raster test](edges.json), [26 scene and size combinations](study.json), [feedback hashes](history.json), [centre crops](crops.png), [Authentic gate](parity.json) |
| remaining uncertainty | One Apple Metal GPU and Chrome build, fixture audio, three full-frame checks. Thinner current strokes and their wider trails need visual review. |
| next | Inspect the reference and geometry columns at native size before deciding whether the extra memory is justified. |

12 December 2026 · [ADR-0014](../../docs/adr/0014-resolution-independent-rendering.md) · approved reference `a447336`. The earlier [sharpening trial](../mleko-detail/RESULTS.md) remains at `e5a6094`.

## Try it

In Player, load a programmable preset with `?profile=enhanced&scale=reference&geometry=native`. Remove the geometry parameter for the approved reference. Use a canvas larger than the reference, typically 1920×1080. Display smoothing was off. Classic display, Authentic and ordinary Enhanced retain their existing paths. The two extra half-float colour targets cost 126.56 MiB at 4K. Memory estimates exclude depth, the existing composite and driver allocations.

## Raster test

The [fixture](native.milk) draws an opaque red polygon and green wave over black. The composite cancels the half-texel offset. Count red pixels from 6 through 249 and divide summed normalised green by canvas width. The latter is proportional to line thickness for a fixed path. The initial absolute threshold of 0.85 was invalid even at 1080p because the curve spans more than one row per column in steep sections. Use the measured 1080p value of 1.2984 with bounds of 1.25 and 1.35. At 4K partial red pixels fell from 5,840 to zero and green coverage fell from 2.5969 to 1.2977. This means harder edges and less light in the isolated wave. The [lossless crops](edges.png) show the same two regions on the reference at left and the candidate at right.

## Measured differences

Use the [same score and sampling method](../mleko-scale/RESULTS.md) for 480 frames per scene, recording 120 previews at 320×180. The reference and projectM 4.1.8 visuals come from the retained [resolution study](../mleko-scale/after.json), including its documented native zero-texture warning. All 20 candidate 4K preview streams changed. Four 1080p checks and the 720p Flower check matched the approved streams byte for byte. The sixth additional run covers Flower at 1440p.

Each gap below is the average absolute difference between 4K and that renderer's 1080p value over 20 presets. Use the approved 1080p values for the candidate since the display branch is inactive there. Motion compares successive samples. Contrast compares adjacent columns. These gaps measure resolution consistency. They cannot establish artistic preference.

| Renderer | Brightness gap | Motion gap | Contrast gap | Near-black / 2,400 |
|---|---:|---:|---:|---:|
| projectM 4.1.8 | 3.332 | 2.456 | 1.935 | 297 |
| Approved grid | 0.103 | 0.141 | 0.201 | 174 |
| Grid + native geometry | 0.127 | 0.128 | 0.193 | 174 |

At 4K mean RGB moved from 50.084 to 50.080 on a 0–255 scale. The largest absolute brightness change was +0.302 in chapter 15. All three arms had 11 identical adjacent preview pairs. The sampling grid can alias fine structures and cannot detect physical frame repeats.

In a separate readback, the SHA-256 hashes of both RGBA16Float history surfaces matched at frames 1, 30, 120, 240 and 480 for chapters 02, 03 and 09. Compare [centre samples](crops.png) from native-grid Enhanced, approved reference and the candidate from left to right. The rows show Liquid Beats, The Drain to Heaven and Flower at frames 349, 437 and 453. The middle scene has a dark centre. Across its full frame mean RGB moved from 56.039 to 55.979. Flower's full-frame horizontal contrast moved only from 10.110 to 10.115. Foreground rendering cannot reconstruct fine texture already lost in the recursive warp.

## Cost

Fresh browser runs on both builds alternate order by chapter. Wait for GPU completion on each manual step, discard 30 warmups and measure 120 steps per case. Over the 20 4K cases median scene p95 rose from 8.5 to 8.7 ms, worst p95 from 11.5 to 12.0 ms and maximum step from 12.1 to 12.8 ms. Neither build exceeded 16.67 ms in 2,400 measured steps. Chapter 16 rose from 5.8 to 10.4 ms. Single runs include scheduling noise.

Two separate minute-long runs using the browser scheduler recorded 3,603 submission intervals each with a maximum of 16.8 ms on [Flower](live-8.json) and [Strangely Dynamic World](live-17.json). No 33 ms gaps reproduced. The repeated stereo fixture drives the renderer. These observations cover browser submissions only. They do not measure physical scan-out, speaker latency or audio drift.

[Centre crop error](crops.json) against native-grid Enhanced barely changed on Flower (21.5456 to 21.5454) and Liquid Beats (35.6652 to 35.6625). The dark centre in chapter 03 is inconclusive. The sharp synthetic edges are real, but display geometry alone makes little difference to these feedback-heavy examples.

## Reproduction

Use the [resolution study inputs](../mleko-scale/RESULTS.md) with the same pinned presets, manifest and PCM. Serve `a447336` on port 48769 and the candidate production build on 48768. The [probe](probes_geometry.py) checks bundle hashes and injects the score and reset into the real app. OUT must be a fresh directory with manifest.json and music.f32. GRID contains the original reference captures. PACK is the pinned preset root. Run from the worktree root.

```sh
d=verification/mleko-geometry
python3 "$d/study.py" "$OUT" "$PACK"
python3 "$d/history.py" "$OUT" "$PACK"
python3 "$d/live.py" "$OUT" "$PACK"
node "$d/edges.mjs" "$OUT"
python3 "$d/crops.py" "$OUT" "$GRID"
python3 "$d/reels.py" "$GRID" "$OUT" "$OUT/viewer"
cp "$OUT/crops.png" "$OUT/viewer/"
python3 "$d/summary.py" "$OUT"
```

Use summary.py without arguments for the committed data. Run the [six-group Authentic comparison](../shared-rows-4.1.8/RESULTS.md) separately. Each side of the local reel samples 320×180 at 15 fps. The encoder checked all source hashes and verified 2,400 frames with audio over 160 seconds. The MP4 SHA-256 is `ff1d9064dcd4988d24e68a1238711b174621be718a5a0dcf27762139640ffd71`. Chrome playback and chapter selection passed. The raw streams and local reel stay outside Git.

## Verification and recommendation

All 552 Authentic presets passed against the retained projectM 4.1.8 controls. All 2,760 browser images and comparison rows were unchanged. The new geometry study covers 20 presets. The 21 archived checksum entries verified. Build, typecheck, lint, formatting, dead-code and 31 focused Chrome tests passed. The DJ demo synthesis test exceeded five seconds during parallel browser qualification. An isolated rerun with unchanged timeouts passed 1,347 tests with nine skipped. Existing bundle size and dependency-ignore notices remain.

**Needs visual review.** Keep native geometry opt-in. Inspect the isolated edge crops and chapters 03, 09 and 16. The synthetic edge improvement is clear. The three real centre samples show minimal recovery of native-grid detail at a significant memory cost.
