# Music comparison · projectM 4.1.8 and Mleko Authentic

| Field | Finding |
| --- | --- |
| result | complete |
| claim | Native finished faster in 38 of 40 p95 comparisons. Similar scene statistics often survived visible pixel drift. |
| evidence | [40 pairs](measurements.json), 9,600 timed frames after warmup, 9,600 preview frames across both engines, two live browser replays. |
| remaining uncertainty | One M4 Pro, one synthetic composition, eight seconds per visual case, sampled previews and no listener preference panel. |
| next | Profile Psychotic Flower Gelatine Burst at 4K. Compare its CPU encoding and GPU time with a simpler control before changing rendering. |

12 December 2026 · [ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Long feedback study](../1080p-4.1.8/RESULTS.md). Only verification files added on top of `81cb934`. No player, API, profile or earlier evidence changes.

## Timing and motion

| Source | Median of preset p95, native / Mleko | Native lower | Frames over 16.67 ms, native / Mleko | Highest p95, native / Mleko |
| --- | ---: | ---: | ---: | ---: |
| 1920×1080 | 2.82 / 5.55 ms | 18/20 | 0 / 48 of 2400 | 9.55 / 17.40 ms |
| 3840×2160 | 4.81 / 9.80 ms | 20/20 | 0 / 36 of 2400 | 10.26 / 19.40 ms |

Each time is one synchronous step including audio analysis, render submission and GPU completion. Native uses glFinish on the back buffer without swapping. Chrome uses onSubmittedWorkDone on the canvas queue. Neither timed path reads pixels. Wait and process overhead differ. Drop the first 30 of 150 steps per case. These short serial measurements show available headroom under this harness. They cannot rank presentation smoothness or isolate GPU time.

**Performance concern.** Chapter 09 (Psychotic Flower Gelatine Burst) accounts for 83 of Mleko's 84 over-budget steps. Chapter 18 accounts for one at 4K. On the browser's normal scheduler with repeating fixture blocks, [1080p](live-1920.json) recorded 1,803 intervals in 30.05 seconds, max 16.8 ms. [4K](live-3840.json) recorded 1,802 in 30.03 seconds, one 33.3 ms gap. These are document timeline stamps on submit. No native presentation, speaker, input hardware or panel timing was captured.

The median of peak device utilisation samples per timing process was 79.5% / 61.5% at 1080p and 88% / 70% at 4K (native / browser). These are machine-wide AGX readings from ioreg roughly every 200 ms, including startup and other processes. Sample counts differ and some runs are very short. **No GPU efficiency winner can be inferred.**

## Image and beat review

Each engine rendered 480 consecutive 60 Hz ticks at source resolution. Frame 1 and every fourth frame thereafter use the same 320×180 centre-point grid. Metrics precede video compression. This sampling can alias fine detail and miss short events. It does not replace full-resolution gates. In 15 of 20 presets at each resolution, sampled mean absolute RGB error was below 0.01 on a 0–255 scale. Four pairs had byte-identical sampled streams. Raw hashes distinguish exact from rounded scores.

- **Likely equivalent at preview scale** for the low-error group. Similar darkness limits the evidence in chapters 03 and 20 at 4K. Chapter 13 had 11 identical adjacent samples per engine at each resolution. No renderer-specific freeze is demonstrated.
- **Differences to review** in chapters 06 and 08 (Mindblob variants). In the glass texture mix at 1080p, average adjacent-frame change fell from 15.33 to 12.77 and horizontal contrast from 20.09 to 19.23. At 4K motion was 13.79 versus 13.85. The ordinary Mindblob at 1080p had higher mean colour range in Mleko (153.67 versus 148.47). Neither stronger colour nor greater motion automatically improves the artwork.
- **Different patterns with similar overall movement** in chapters 01, 04 and 15. Volcano at 1080p had sampled error 4.12 but mean brightness 18.41 versus 18.38 and motion 10.78 versus 10.77. The previous 60-second test used another signal. An eight-second match cannot clear its later misses.
- **Beat response** uses the difference between mean movement in three samples starting at each beat and the preceding three, averaged over 15 beats. Largest absolute gap between engines was 0.111 RGB levels or less. This is a coarse movement proxy. It cannot resolve onset latency or establish whether a scene responded musically.
- Native OpenGL emitted zero-texture warnings in 14 of 20 video runs per resolution including both Mindblob variants. Their effect remains unresolved. No artistic defect or improvement is established from these statistics alone.

Brightness is the mean of all RGB values. Colour range is mean max minus min channel per pixel. Horizontal contrast and movement use absolute adjacent pixel and adjacent frame channel differences. The raw file includes brightness and movement series, timings, source hashes, logs and GPU samples.

## Replay

Use the [pinned native installation](../native/build-4.1.8.sh) from the 1080p study and the original pack. The harness checks the exact library and bundle hashes. A rebuild with a different hash needs review of the instrumentation. The two in-memory browser substitutions expose the existing reset and supply music at the fixture call. The production bundle on disk is unchanged. Chrome 159.0.8154.58 ran on Apple Metal 3. Native ran first. No GPU benchmarks overlapped.

[Preparation](prepare.py) selects the four earlier feedback cases and ranks remaining files by a static workload proxy based on blur, texture reads, enabled components, per-pixel equations and size. The 16 highest skew towards Flexi presets. The original 120 BPM loop uses a kick, percussion, bass, stereo arpeggio and chords. Both paths consume the same interleaved 48 kHz float32 file, 800 stereo frames per step.

Run from this checkout with Node 24, Python 3, macOS developer tools and ffmpeg. Set PACK, INSTALL and OUT to absolute paths. Build with bun run build and serve with bun run preview --host 127.0.0.1 --port 48768 --strictPort in another terminal.

```sh
set -e
q=verification/music-4.1.8
d=$(mktemp -d)
python3 "$q/prepare.py" "$d" "$PACK" "$INSTALL"
python3 "$q/run.py" "$d" "$PACK" native 0 20
python3 "$q/run.py" "$d" "$PACK" web 0 20
node "$q/metrics.mjs" "$d"
python3 "$q/live.py" "$d" "$PACK"
python3 "$q/reels.py" "$d" "$OUT"
python3 "$q/review.py" "$OUT" "$d"
```

The viewer reads the measurements used to encode the reels. Local reels remain outside Git. Each contains 2,400 frames at 15 fps with 160 seconds of stereo audio. Both streams were checked with ffprobe. Chrome playback, preset selection, source switching and reveal were exercised. Native stays left. Captions can be hidden but order is fixed. Review the loops at normal speed for preference. Avoid playback if sensitive to flashes.

**Recommendation — needs follow-up.** Retain the existing Authentic gates. Investigate the timing outlier first and review the Mindblob pairs before adjusting their visual behaviour.
