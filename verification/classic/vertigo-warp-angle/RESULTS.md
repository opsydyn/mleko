# Vertigo: the warp angle from macOS atan2f

_Goody - Vertigo_ now matches projectM 4.1.3 on the Apple M4 Pro byte for byte for its first three frames, instead of two. Its first difference was at frame 3, where 16 pixels differed because of the warp angle. The next difference, at frame 4, comes from a thick classic waveform, and the preset still fails from frame 30.

projectM computes each warp vertex's angle on the CPU with the platform's `atan2f` and passes it to the warp shader. Widmo computed the angle in the warp shader with the GPU's `atan2`. Per-pixel equations used the nearest float32 angle, but macOS `atan2f` returns a neighbouring float32 at 52 of the 825 vertices at 640 × 400. Widmo now reproduces macOS `atan2f` bit for bit, and passes the results to both the warp shader and the per-pixel equations.

Replaying the 120 importable originals that read the angle gained no checkpoints and lost none:

- byte-identical checkpoints rose from 723 to 736;
- mean RGB error over the corpus fell from 0.17600 to 0.17568.

The ledger still records **527 matches, 14 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 1 of the warp-angle fixture: projectM and Widmo with the GPU angle, the nearest float32 angle and macOS atan2f, with the pixels that differ](fixture-frame-1.png)

_Frame 1 of the [warp-angle fixture](../../fixtures/warp-angle.milk). Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more. Top row: the GPU's `atan2` in the warp shader, as before, with 5,486 pixels differing. Middle row: the nearest float32 angle, with 719. Bottom row: macOS `atan2f`, with none._

## Where the frames diverged

| Frame | Pixels differing, before | Over 3 levels | After | Over 3 levels |
| ----: | -----------------------: | ------------: | ----: | ------------: |
|     3 |                       16 |             4 |     0 |             0 |
|     4 |                       97 |            18 |     8 |             8 |
|     5 |                      370 |            72 |    27 |            24 |
|     8 |                   15,868 |         8,316 | 1,063 |           685 |

[Frame trace](trace.json)

The warp shader samples the image at an offset taken from `sin(ang*20 + 0.1*time)`. Diagnostic copies replaced the warp output at frame 3 with intermediate values amplified 64 times, among them the sine, the sampled texel and the sampling coordinate. Each differed from projectM where the warp shader's angle differed from projectM's. With the angles that macOS `atan2f` returns, every diagnostic matched byte for byte.

projectM stores each vertex's angle as an attribute: `atan2f` of the float32 aspect-scaled coordinates, with 0 at the centre vertex. The rasterizer interpolates it across each triangle. Widmo already stored the radius this way.

## macOS atan2f

The disassembly of `atan2f` in the reference host's libm shows this method:

- It picks an octant by comparing the coordinates.
- It divides the smaller coordinate by the larger in float64.
- It evaluates a rational approximation: four fused multiply-adds, then products, all in float64.
- It adds or subtracts π/2 or π, then rounds once to float32.
- On the negative x axis it returns a float32 π one step below the nearest.

The rounding of that approximation explains the 52 vertices that differ from the nearest float32. [float32.ts](../../../packages/widmo/src/float32.ts) reproduces it with an exact fused multiply-add.

## Production change

- `atan2f` in [float32.ts](../../../packages/widmo/src/float32.ts) gives macOS libm's float32 angle.
- [legacy.ts](../../../packages/widmo/src/legacy.ts) stores each warp vertex's angle next to its radius, and gives per-pixel equations the same `atan2f`.
- When a warp shader reads `ang`, [legacy-gpu.ts](../../../packages/widmo/src/legacy-gpu.ts) reads the stored angle instead of computing `atan2`.

Unit tests:

- `atan2f` matches 700 samples of the library's output bit for bit. The samples cover every octant, the diagonals, signed zeros and ratios near 2⁻²². It also matches every warp vertex at 640 × 400, 401 × 641 and 640 × 401. A sweep of 20,500 pairs also matched in full.
- The warp test checks the stored angles at vertices where the library differs from the nearest float32, and on the negative x axis. The nearest float32 fails it.

## Regression fixture

The [fixture](../../fixtures/warp-angle.milk) writes `frac((sin(ang*k + c*time)*0.5 + 0.5)*64)` into each channel, with three different `k`. With the change it matches projectM byte for byte at all 120 frames. The comparison requires byte identity at its five checkpoints. [Fixture measurements](fixture-metrics.json)

| Angle source            | Pixels differing at frames 1 to 120 | Over 3 levels |
| ----------------------- | ----------------------------------: | ------------: |
| macOS `atan2f`          |                                   0 |             0 |
| Nearest float32         |                          719 to 910 |       4 to 24 |
| GPU `atan2` in the warp |                      5,345 to 5,681 |     76 to 132 |

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The 120 importable originals whose per-pixel equations or warp shaders read `ang` were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 49 of them. [Replayed originals](affected.json)

| Measure                                                    |  Before |   After |
| ---------------------------------------------------------- | ------: | ------: |
| Originals matching at all five checkpoints                 |     527 |     527 |
| Passing checkpoints gained or lost                         |       — |  +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |     723 |     736 |
| Mean RGB error over all 2,705 checkpoints                  | 0.17600 | 0.17568 |
| Mean RGB error over the 600 replayed checkpoints           | 0.30024 | 0.29881 |

Mean RGB error fell at 132 checkpoints and rose at 4, by at most 0.000043, at frame 90 of _Redi Jedi - i dont think those were portabello mushrooms_. Thirteen checkpoints became byte-identical, among them three of _Fvese - Snowflake Like 2_ and three of _Rovastar - VooV's Organic Light_. None lost byte identity.

_Vertigo_ fell from 3.18 to 2.90 at frame 90, where 4.0% of its pixels still change, and from 2.02 to 1.55 at frame 120, which it already passed. _martin - Geiss - Psychotic Roulette_ still diverges.

## What remains

- At frame 4, _Vertigo_ and _Goody - Vertigo - revisited_, which does not read the angle, both differ at the same 8 pixels near (587, 200). There the thick classic waveform, mode 7, steps down a row one column earlier in projectM. Both presets' feedback grows those pixels, and this is the next difference to trace.
- Fourteen originals still diverge. None fails at a single checkpoint: three first fail at frame 30, six at frame 60 and five at frame 90.

## Next difference

The frame-4 step was traced next. It came from [mode 7's row rule](../vertigo-double-line/RESULTS.md), which now follows projectM's flipped frame.

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/mindblob-compound/corpus.json --select …
python3 verification/native/closeout.py verification/classic/mindblob-compound/corpus.json "$BATCH"
```
