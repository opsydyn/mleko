# Rack view verification

The design is in [the Rack view plan](../../docs/plans/2026-12-08-rack-player-view.md), and
phase 1's steps are in [its phase 1 plan](../../docs/plans/2026-12-09-rack-view-phase-1.md).

## The three-preset gate

Before the third Milk ships, three demanding presets must hold DJ mode's frame numbers.
They do.

Chrome 159 ran the rack test scene from the production playground build. All three Milks
ran DJ mode's demanding blur preset (`long-preset.milk`, the same file and hash as
[DJ mode's 1080p runs](../dj-mode/RESULTS.md)). Main was 1920 × 1080, showing the Mix at its
centre, so both of its sides were drawn every frame. Each monitor was 640 × 360, showing
Milk A and Milk C. The run lasted ten minutes, and then C slept for two minutes while two
Milks ran.

| Measurement                 |           Three Milks |   Two Milks, C asleep |    DJ mode, two decks |
| --------------------------- | --------------------: | --------------------: | --------------------: |
| Duration                    |                10 min |                 2 min |                10 min |
| Frames                      |                36,025 |                 7,205 |                35,999 |
| Median / p95 / p99 interval | 16.7 / 16.7 / 16.8 ms | 16.7 / 16.7 / 16.8 ms | 16.7 / 16.7 / 16.8 ms |
| Longest interval            |               16.8 ms |               16.8 ms |               33.4 ms |
| Intervals of 25 ms or more  |                     0 |                     0 |                    13 |
| Render passes per frame     |                    33 |                    23 |                    19 |

Every frame stepped each awake Milk once: 36,024 steps each for A, B and C. With C asleep,
C was stepped 0 times, and each frame drew 10 fewer render passes. A sleeping Milk costs
no GPU time. [Capture with bundle hashes and every interval](three-presets-1080p.json) ·
[Probe](three-presets.mjs)

The DJ mode column is its [integration run](../dj-mode/integration-10m-summary.json), on
an earlier build, while the machine also ran development checks.

### What this does not measure

- **Audio.** The test scene's Milks hear silence. Audio onset to picture, and drift, are
  measured once the Rack view plays a track in the running session (phase 1, step 8).
- **Timing source.** Intervals here are the program's own frame timestamps, taken at each
  draw. DJ mode's probe stamped each GPU submission. Both follow the display's frames.
- **One machine.** These are headless Chrome runs on one Mac, which did not record its GPU adapter. Slower
  GPUs may not hold three. The design's fallback, which lets only two Milks run at once,
  is not built.
