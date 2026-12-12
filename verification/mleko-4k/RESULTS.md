# Mleko Enhanced · 4K render passes

| Field | Finding |
|---|---|
| result | complete |
| claim | Both previous 4K outliers met 16.67 ms p95 in the 20-preset run and all four paired retests per preset. |
| evidence | [Original study](../mleko-bounded/RESULTS.md), [new measurements](measurements.json), [Authentic verification](parity.json) and paired results below. |
| remaining uncertainty | One M4 Pro, Chrome 159.0.8154.58 and one music fixture. Browser intervals measure submissions. Display and speaker latency remain unmeasured here. |
| next | Review the isolated optimisation. Keep Enhanced opt-in and repeat on another GPU before broader promotion. |

12 December 2026 · [ADR-0013](../../docs/adr/0013-enhanced-milkdrop-rendering.md) · original build `0779f9f`.

## Before and after

Render time in milliseconds includes input evaluation, submission and the wait for GPU completion. There is no readback during timing. Each fresh process runs 150 steps. Discard 30 warmup steps and take the nearest-rank p95 of 120. The historical and new sweeps were separate runs. The paired comparison uses the same two production builds in balanced order (ABBA BAAB), four p95s per version. Hardware WebGPU, DPR 1 and the same stereo score throughout.

| Chapter | Render passes | Historical → new 4K p95 | Paired median p95 | Paired steps over budget per 480 |
|---|---:|---:|---:|---:|
|[09 · Psychotic Flower Gelatine Burst](paired-8.json)|81 → 10|17.60 → 12.20|12.30 → 10.45|0 → 0|
|[18 · Strangely Dynamic World](paired-17.json)|32 → 11|17.10 → 11.40|14.80 → 9.95|10 → 0|

The preserved 4K sweep recorded 41 late steps in 2,400. The new sweep recorded zero. Across all 20 presets, median / maximum p95 changed from 11.70 / 17.60 to 8.40 / 13.10 ms at 4K and 5.80 / 8.00 to 4.80 / 6.90 ms at 1080p. Both 1080p runs had zero late steps. Individual times vary. Flower's paired baseline also met the target in all four runs.

**GPU timestamp profiles** measured separately over 180 steps including 30 warmup. Median first-pass start to last-pass end for Flower fell from [4.78](base-8.json) to [2.29 ms](new-8.json). Strangely Dynamic World increased from [3.80](base-17.json) to [4.46 ms](new-17.json). The wall-clock improvements do not establish uniformly lower GPU time. The raw frame columns are fill, encode, wait, total, GPU and pass count. File indices are zero-based.

## Live 4K pacing

Each 30-second replay used the browser scheduler and repeating fixture blocks. Flower recorded one gap of [33.3 ms before](live-8-before.json) and [33.4 ms after](live-8-after.json). Strangely Dynamic World recorded one gap of [33.3 ms before](live-17-before.json) and [33.2 ms after](live-17-after.json). Each averaged 60 Hz. Two additional candidate runs with a separate animation callback observer peaked at 16.8 ms for both [Flower](pacing-8.json) and [Strangely Dynamic World](pacing-17.json). They did not reproduce the gap, so its cause remains unresolved. These document timeline measurements cannot prove displayed frame delivery.

## Why this preserves the scene

The previous Enhanced renderer reversed rows around geometry four times on Flower and ten on Strangely Dynamic World. The warp already has the orientation and colour precision the geometry needs. The [geometry planner](../../packages/widmo/src/legacy-geometry.ts) places the leading compatible draws directly after the warp. [The session](../../packages/webgpu/src/graph-session.ts) shares the colour attachment until the target or load semantics change. This removes those row reversals and keeps the final copy to history. The Player retains full render resolution, bounded colour, blend order and the existing audio path. Authentic, historical replay and the default selection are unchanged.

All 40 sampled Enhanced RGB stream hashes match the retained study across 4,800 sampled images. Each eight-second sequence rendered 480 frames, sampling a 320×180 grid every fourth frame. The full GPU surface including alpha also matched in all 32 comparisons of [Flower](surfaces-8.json) and [Strangely Dynamic World](surfaces-17.json), at frames 1, 30, 60, 90, 120, 240, 360 and 480 at both sizes. These checks cover the sampled points only.

## Checks

The new geometry test failed on the original layout. The overlap browser control recorded ten original passes and four candidate passes. The test initially expected RGB (128, 0, 128). A direct baseline replay showed (127, 0, 127), matching the candidate. The regression now asserts the measured value. All 18 Enhanced and fidelity browser tests passed. Unit tests passed 1,339 with nine skipped. Build, typecheck, lint, formatting, dead-code and 21 historical checksums passed with existing chunk-size and ignored dependency notices.

All 552 Authentic presets passed against retained projectM 4.1.8 references. All 2,760 hashes and all ledger rows were unchanged. The Enhanced sweep covers the 20 music presets only.

**Recommendation — needs review.** The optimisation is isolated to the worktree. No merge or deployment.

## Replay

Use the [previous music inputs](../mleko-bounded/RESULTS.md) and fresh scratch D containing copies of manifest.json and music.f32. Set BEFORE to the saved production dist from 0779f9f. Serve that dist on 127.0.0.1 port 48769 and the candidate build on 48768 with Vite preview. The harness validates both bundle hashes before injecting the score and exposing the existing reset. Run serially.

```sh
k=verification/mleko-4k
python3 "$k/prepare.py" "$BEFORE"
for i in 8 17; do
  node "$k/profile-before.mjs" "$D" "$PACK" "$i" 3840 180 > "$D/base-$i.json"
  node "$k/profile-after.mjs" "$D" "$PACK" "$i" 3840 180 > "$D/new-$i.json"
done
python3 "$k/compare.py" "$D" "$PACK"
python3 "$k/study.py" "$D" "$PACK" "$MUSIC"
python3 "$k/pacing.py" "$D" "$PACK"
python3 "$k/summary.py" "$D"
```

Omit the directory argument to summary.py for an offline check of the committed results. Run the [six-group corpus procedure](../shared-rows-4.1.8/RESULTS.md) through verify.py in a fresh output directory to check Authentic separately.
