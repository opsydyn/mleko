# Programmable MilkDrop compatibility

On 1 December 2026, the standalone Widmo playground loaded four original local files and compared its output with native projectM 4.1.3 on an Apple M4 Pro. The test held both engines at 60 logical frames per second and supplied identical 48 kHz stereo PCM. Each of the 120 frames was compared at 640 × 400 and DPR 1. The measures below are the worst individual frame for each column. [Thresholds and foreground mask](../criteria.md) · [Raw frame measurements, file hashes and timings](measurements.json)

| Original preset | Frames passing | Max mean RGB error (0–255) | Max pixels differing by >16 | Min foreground precision | Min foreground recall |
| --- | ---: | ---: | ---: | ---: | ---: |
| afterglow.milk | 120/120 | 0.220 | 0.03% | 99.99% | 100.00% |
| club.milk | 120/120 | 0.331 | 0.25% | 99.87% | 99.90% |
| evolving.milk | 120/120 | 0.233 | 0.22% | 99.92% | 99.91% |
| 003.milk | 120/120 | 1.181 | 2.39% | 99.84% | 99.81% |

The preserved First Light scene passed all 120 native frames through each of its two input paths. The production browser suite also exercised drag-and-drop, a rejected WGSL type error, scene replacement, resize, cleanup and a real local MP3. The four new visual comparisons used the repeatable stereo fixture. Frame 1 of `003.milk` was black in both engines. Foreground precision and recall are recorded only where the corresponding mask is nonempty.

[Side-by-side native and Widmo screenshots](comparison.png) · [Silent capture of all four animations](presets.mp4)

## 1080p playback

Chrome 158 drew at 1920 × 1080 on the hardware Metal adapter. Each preset ran for at least 600 measured submission intervals after a resize. The refresh estimate sums intervals exceeding the nominal 60 Hz cadence, rounded to whole refreshes. Browser resource counts stayed constant during each run. These measurements cover the recorded hardware and session duration.

| Preset | Intervals | p50 ms | p95 ms | p99 ms | Estimated missed refreshes |
| --- | ---: | ---: | ---: | ---: | ---: |
| afterglow.milk | 654 | 16.7 | 16.7 | 16.8 | 0 |
| club.milk | 653 | 16.7 | 16.8 | 16.8 | 0 |
| evolving.milk | 653 | 16.7 | 16.8 | 16.8 | 0 |
| 003.milk | 654 | 16.7 | 16.8 | 16.8 | 0 |

## Reproduce

Build the pinned native comparator with `bash verification/native/build.sh "$reference_dir"`, where `reference_dir` is a new directory. Copy the printed reference executable path into `reference_exe`. The corpus runner takes original files from disk, captures native frames into a fresh temporary directory, prints its manifest path and starts the production browser suite. Supply the same preset bytes to reproduce the hash-qualified run.

```sh
WIDMO_ALL_FRAMES=1 WIDMO_CORPUS_TIMING=1 bun verification/native/corpus.ts \
  "$reference_exe" "$ibiza_dir/afterglow.milk" "$ibiza_dir/club.milk" \
  "$ibiza_dir/evolving.milk" "$downloads_dir/003.milk"
```

For a shorter comparison, omit both environment variables. Each file then uses frames 1, 30, 60, 90 and 120. To include all 120 First Light reference frames, first run its native build with `WIDMO_ALL_FRAMES=1` and set `WIDMO_REFERENCE_DIR` to its PNG directory during the browser run.

## Compatibility boundary

The imported scene executes frame, mesh, shape and point equations, samples previous-frame history, draws untextured polygons and custom waves, and runs the authored composite shader. The `003.milk` file also executes an authored warp shader. The supported HLSL subset includes arithmetic, float vectors, swizzles, selected intrinsics, main-texture sampling and the first composite blur level. The generic WebGPU host owns attachment ordering and allocation. projectM is used by the independent reference executable.

The evidence covers these files, input and duration. Additional EEL constructs, shader control flow, external textures, higher blur levels, spectrum waves, textured shapes and additional default waveform modes require more implementation and reference cases. The native three-field First Light signal trace lacks the six instantaneous and attenuated bands used here. Programmable scenes use PCM analysis for both the synthetic fixture and local MP3s.
