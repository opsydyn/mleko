# Shared rows for interleaved shape instances

| Field | Finding |
| --- | --- |
| result | complete |
| claim | Flower now uses four full-screen row copies instead of 68. All 2,760 corpus images retained their SHA-256 hashes. |
| evidence | [Parity](parity.json), [music](measurements.json), [paired 1080p](paired.json), [full surfaces](surfaces.json), [sync](sync.json) |
| remaining uncertainty | Single M4 Pro. Browser timings vary. The aggregate 1080p p95 did not improve. No physical speaker or panel measurement. |
| next | Repeat the paired timing on a second GPU before extending the optimisation to other scene types. |

12 December 2026 · [ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Previous GPU investigation](../flower-4.1.8/RESULTS.md) · [Original music comparison](../music-4.1.8/RESULTS.md)

## Change

Authentic now rasterises interleaved outlines in the same reversed-row texture as their fills. Only the raster quad and fragment row change orientation. Endpoint coordinates, half-pixel offsets, coverage, blend selection and draw order remain in place. [Geometry planning](../../packages/mleko/src/legacy-geometry.ts) walks contiguous runs once and retains occurrence indices across skipped variants. The two 16-instance shape groups and following waveform can share one round trip. The first non-interleaved group retains its own pair. The 4.1.3 replay retains history-oriented outlines. No public API or audio changes.

## Flower measurements

Chrome 159.0.8154.58, hardware WebGPU, Apple Metal 3, DPR 1. Milliseconds below. Profiles and music runs are separate. Music p95 uses a CPU clock through GPU completion, excluding the first 30 of 150 steps. GPU medians use first and last render pass timestamps over 150 of 180 steps.

| Source | GPU median before → after | Music p95 before → after | Music steps over 16.67 ms before → after |
| --- | ---: | ---: | ---: |
| [1080p](profile-1920.json) | 6.42 → 2.95 | 17.4 → 10.4 | 48 → 0 |
| [4K](profile-3840.json) | 10.42 → 4.39 | 19.4 → 9.5 | 35 → 0 |

Both profiles show 145 → 81 submitted passes, including 68 → 4 full-frame orientation copies. GPU times include other passes. The previous 1080p GPU median also varied up to 11.47 ms across runs. A [30-second 1080p replay](live-1920.json) with repeating music produced one 33.4 ms interval (previously zero). [4K](live-3840.json) produced one 33.4 ms interval (previously one 33.3 ms interval). Document timeline submission timestamps do not establish physical display repeats.

Across the same 20 presets, all 4,800 measured candidate steps stayed below 16.67 ms, versus 84 over budget previously. The median of preset p95 values moved from 5.55 to 7.00 ms at 1080p and 9.80 to 7.05 ms at 4K. To check the 1080p increase we ran the builds back to back, alternating order per preset. The paired median moved from 8.05 to 8.45 ms, while Flower improved from 17.3 to 10.2 ms. Only Flower had a different cumulative pipeline count in the music comparison. These short runs show a repeatable gain on Flower. They do not establish a general speedup or resolve the small paired increase.

## Fidelity

The six groups replayed 552 unmodified source files at 640×400 against the retained projectM 4.1.8 references at frames 1, 30, 60, 90 and 120. [Verification](verify.py) checked source bytes, all native images and browser hashes against the [previous browser ledger](../frame-60-4.1.8/png-hashes.json) and [native ledger](../blur-4.1.8/png-hashes.json). No changed browser PNGs or metrics. The earlier joined-line and native diagnostic caveats still apply.

All 40 browser RGB stream hashes from the music test matched the prior build at the 320×180 sampling grid, 120 samples per case. The native side of the music report is reused. For Flower we also compared the complete four-channel surface at frames 1, 30, 60, 90, 120, 240, 360 and 480 at both resolutions. All 16 pairs matched. These checks establish preservation at the measured points. Previously documented long-feedback differences from projectM remain open.


## Playback synchronisation

[Before](before-sync.json) and [after](after-sync.json) used a two-minute muted 48 kHz pulse run on each route at 1080p. [The fixture generator](marker.py) adds a centre marker driven by an unused register to a copy of Flower. It retains the original shapes, feedback and blur. The independent worklet detects audio onsets. The marker is timestamped at submission and checked by asynchronous pixel readback. This is an internal offset. Line-in uses a generated MediaStream. No camera, Yeti or physical output route was measured.

| Route | Paired before → after | Median ms | p95 ms | 33 ms intervals |
| --- | ---: | ---: | ---: | ---: |
| MP3 | 119/119 → 118/119 | 14.73 → 14.19 | 23.50 → 24.27 | 0 → 1 |
| Generated line-in | 118/118 → 118/118 | 14.73 → 15.02 | 23.23 → 23.73 | 1 → 1 |

All four runs had 16.8 ms p99 intervals. No pixel prediction mismatches or skipped reads. All tracked buffers and textures were released on close. The final MP3 onset was logged at audio elapsed 120.104 s. The final captured submission was at wall elapsed 120.069 s and visual capture stopped at 120.087 s. The [harness](../audio-sync/long-browser.mjs) still receives worklet messages during an 80 ms readback drain. The two clocks are distinct. The unmatched endpoint remains in the raw count. No earlier onset was unmatched. These runs cannot establish a latency improvement or long-set drift.

A [70-second file repeat](repeat.json) stopped between pulses. Both builds matched 69/69. Median and p95 moved from 15.00 / 27.27 ms to 15.02 / 23.77 ms. The candidate again had one two-refresh interval. The repeat supports a cutoff effect in the original count.

## Reproduction

Use macOS, Node 24, Bun, Python 3 with assertions, hardware Chrome, Playwright and ffmpeg. Preserve the baseline dist from 00d496c as BEFORE. Build this revision with `bun run build`. Serve the baseline and new dist on 127.0.0.1 ports 48769 and 48768 respectively. The source substitutions in the benchmark scripts are tied to the exact bundle. Raw pulse results contain the bundle hashes. The renderer in the corpus and pulse checks is unpatched.

For the corpus, follow the [six-group procedure](../frame-60-4.1.8/RESULTS.md#reproduction-and-limits). Use a fresh output directory O and the manifest directory S with batch0.json through batch5.json and their corresponding after0-scan.json through after5-scan.json. Supply PACK containing Milkdrop-Original and MUSIC with the [previous native outputs](../music-4.1.8/RESULTS.md#replay), score and manifest. Start hardware jobs one at a time.

```sh
set -e
z=verification/shared-rows-4.1.8
m=verification/music-4.1.8
for i in 0 1 2 3 4 5; do
  MLEKO_MILK_CORPUS="$S/batch$i.json" node_modules/.bin/playwright test -c apps/playground/playwright.config.ts -g 'native comparison' --fully-parallel --workers=4 --output "$O/run$i" --reporter=json > "$O/run$i.json"
  python3 verification/native/ledger.py "$S/after$i-scan.json" "$O/run$i.json" "$O/run$i" e03b83e3338d8f1ed6cbcf908c719f249ef24288 > "$O/ledger$i.json"
done
python3 "$z/verify.py" "$S" "$O"
cp "$MUSIC/music.f32" "$MUSIC/manifest.json" "$O/"
python3 "$z/prepare.py"
for w in 3840 1920; do
  node "$z/profile.mjs" "$O" "$PACK" 8 "$w" 180 > "$O/profile-$w.json"
done
python3 "$z/live.py" "$O" "$PACK"
python3 "$z/run.py" "$O" "$PACK" web 0 20
for f in "$MUSIC"/*-pm.*; do ln -s "$f" "$O/"; done
node "$m/metrics.mjs" "$O"
python3 "$z/surfaces.py" "$O" "$PACK"
python3 "$z/paired.py" "$O" "$PACK"
python3 "$z/marker.py" "$PACK"
node "$z/marker.mjs" "$BEFORE" "$O/before-sync.json" 120 file,line
node "$z/marker.mjs" apps/playground/dist "$O/after-sync.json" 120 file,line
python3 "$z/sync.py" "$O"
node "$z/marker.mjs" "$BEFORE" "$O/before-repeat.json" 70 file
node "$z/marker.mjs" apps/playground/dist "$O/after-repeat.json" 70 file
python3 "$z/sync.py" "$O" --repeat
```

The generated observers and marked preset are ignored. Run `python3 verification/shared-rows-4.1.8/sync.py verification/shared-rows-4.1.8` for an offline replay of the pulse analysis.

## Checks

Two new tests failed on the baseline before implementation. The workspace passed 1,338 tests with nine skipped. 24 Playwright checks passed including five fresh 4.1.8 shape comparisons, the five historical shape controls and the fidelity suite. The native client was recompiled from reference.mm against the pinned 4.1.8 library after the earlier temporary executable failed its version check. Native OpenGL logged a zero-texture warning on the textured shape case. Build, typecheck, lint, formatting, dead-code analysis and the 21 historical checksums passed. Fallow now knows the five previously unregistered music, profiling and 1080p entry points. The existing Vite chunk size warning and Fallow dependency note remain.

**Recommendation — needs review.** The change is isolated to the parity worktree. No merge or publication.
