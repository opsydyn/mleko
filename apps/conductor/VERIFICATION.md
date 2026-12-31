# Standalone laboratory verification

[PR #72](https://github.com/opsydyn/mleko/pull/72) tracks the complete experimental laboratory. Keep the lab separate from the main application. **Release and integration remain on hold.** The shipped binaries passed the regression suite, but the audience renderer and Midway missed sustained cadence, and two newer Blood compilers changed pixel output.

## Mac baseline

The Mac review started at `6ec56c0612ec46028aac8fc598ef6d89267822ae`. The final code and test revision was `8c89d5b552dafd9485a4c9a819bd0edf35852692`. The local runs used a Mac mini M4 Pro with 12 CPU cores, 16 GPU cores, 24 GB unified memory, macOS 26.6.2 and Chromium 161.0.8219.4 with ANGLE Metal. Browser diagnostics and the WebGL renderer identified the Apple GPU. Audio output was muted.

Across the initial runs and targeted reruns, the supplied engine passed 1,175 Node tests and instrument parity. All 27 Synapse workflows and 18 Conductor browser reports passed. The clean build produced 59 players from a checkout with 83 scores. The browser sweep opened all players and 18 additional generated pages. The static server returned a favicon 404. Root affected CI covers dead code, formatting, lint and type checking. Run the laboratory checks separately using [the Mac handoff](MAC-HANDOFF.md).

## Thirty-minute runs

Each workload ran separately at 1920 × 1080. The target was 108,000 frames. A–C measure renderer updates and D measures draws into the audience canvas. These counts cannot establish physical presentation timing. The existing Milk feedback surface was 771 × 434 behind the full-size output.

| Workload | Updates or decoded frames | Rate | p99 interval | Intervals over 33.33 ms |
| --- | ---: | ---: | ---: | ---: |
| Ibiza WASM SIMD | 108,005 | 60.002 Hz | 18.4 ms | 0 |
| Ibiza WebGL | 108,005 | 60.003 Hz | 22.4 ms | 0 |
| Phantom Midway Graph with 3D | 107,820 | 59.899 Hz | 18.7 ms | 105 |
| Conductor Live audience | 103,424 | 57.457 Hz | 33.1 ms | 943 |
| Conductor Live recording | 108,011 | 60 fps media | Unmeasured | Unmeasured |

Matched paused first frames gave RGB SSIM of 0.999801 for Ibiza and 0.999735 for Midway comparing WASM and WebGL. Moving-sequence equivalence remains unverified.

The disk-backed recording ran for 1,800.136 seconds. FFmpeg and ffprobe verified 108,011 distinct decoded thumbnails, 216,022 packet timestamps, exact 24-bit stereo PCM and the exact embedded score after 8,669 gestures. There were zero transport misses, 868 clock adjustments and a peak queue of 167 of 180 frames. A private profile failed after 473 seconds with movie storage full despite available host space. The separate one-minute contention run peaked at eight queued frames.

## Open release gates

- Profile the audience worker, bitmap transfer and paint. Rerun both Live and Midway at unchanged quality and account for missed slots. Check physical scanout separately.
- Reproduce with Blood 0.0.19 and LLVM 19. Blood 0.0.26 passed 130 native tests, check and lint. All three locally rebuilt hashes differed. Both 0.0.26 and 0.0.27 failed the exact-pixel cases in [milk-differential](tests/stage/milk-differential.test.mjs) and [milk-midway-simd](tests/stage/milk-midway-simd.test.mjs). Restoring just the supplied core returned 1,175 passes with the rebuilt raster and Synapse modules. Keep the shipped binaries and exact assertions.
- Verify storage warnings and recovery before promising long private recordings. Preserve the three-second encoder safeguard.
- Complete human listening, real music classification, device changes, physical MIDI, VoiceOver, Retina and external audience display checks. CoreMIDI reported no endpoints. Simulated providers and disposable profiles covered Synapse policy and preferences.

Keep generated players, private sessions, recordings and raw verification artifacts outside Git. Update this record with the tested revision and measurements when a gate changes.
