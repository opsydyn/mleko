# Vertigo: double lines in the flipped frame

_Goody - Vertigo_ and _Goody - Vertigo - revisited_ now match projectM 4.1.3 on the Apple M4 Pro byte for byte for their first four frames, instead of three. At frame 4 both differed at the same 8 pixels: their thick double line, waveform mode 7, stepped down a row one column later than in projectM.

projectM draws its classic lines into a framebuffer whose rows run from the bottom, so a line sample exactly on a row boundary lights the other row. Widmo already drew the other classic lines in a frame flipped the same way, after the [line-tie trace](../slowfast-line-ties/RESULTS.md). Mode 7 still used an earlier rule that moved a vertex within 1/256 of a row boundary down by 1/128 of a row. Mode 7 now uses the flipped frame too, and the earlier rule is gone from it.

Replaying the 111 importable originals that draw mode 7 as lines gained 2 checkpoints and lost none:

- byte-identical checkpoints rose from 736 to 757;
- mean RGB error over the corpus fell from 0.17568 to 0.17454.

_Geiss - Explosion 3_ now passes frames 60 and 90, and fails only at frame 120. The ledger still records **527 matches, 14 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 4 of Goody - Vertigo near (587, 200), magnified 16 times: projectM, Widmo before and Widmo after](frame-4.png)

_Frame 4 of Goody - Vertigo, columns 578 to 597 and rows 196 to 204, magnified 16 times. Left: projectM. Middle: Widmo before the change, whose thick line steps down one column later. Right: Widmo after it, identical to projectM._

## Where the frames diverged

After the [warp-angle correction](../vertigo-warp-angle/RESULTS.md), both presets first differed at frame 4. Every differing pixel lay in columns 587 to 589, rows 199 to 202, by about 64 levels in each channel. There the line's four thick copies step down a row, and projectM stepped one column earlier. [Frame trace](trace.json)

| Frame | _Vertigo_, before | After | _revisited_, before | After |
| ----: | ----------------: | ----: | ------------------: | ----: |
|     4 |                 8 |     0 |                   8 |     0 |
|     5 |                27 |     0 |                  29 |     3 |
|     8 |             1,063 |     4 |               2,182 |    12 |
|    12 |            44,023 |    55 |              61,296 |   110 |

_Pixels differing from projectM._

Three builds were each replayed against the same projectM capture:

- **projectM's float32 line maths.** `ClipWaveformEdges` and `DoubleLine` compile to float32 fused multiply-adds. A port of those steps left every frame unchanged, so it was not kept.
- **The flipped frame, with that port.** Frame 4 matched byte for byte.
- **The flipped frame alone.** Every frame was identical to the build with the port.

## Production change

[classic-wave.ts](../../../packages/widmo/src/classic-wave.ts) draws mode 7 as a smoothed line, like modes 0, 1, 5, 6 and 8. The geometry stage no longer offers the row-aligned variant, whose bias only mode 7 used. The centred spiro keeps its own boundary rule. [Geometry stage](../../../packages/widmo/src/legacy-gpu.ts)

The unit test for the flipped frame now covers mode 7, thin and thick. It failed before the change. The [flat double line](../../fixtures/flat-double-line.milk), which the earlier rule was introduced for, still lands on projectM's rows.

## Regression fixture

The [fixture](../../fixtures/double-line-slopes.milk) draws a flat, thick double line on a black frame. Each frame it changes the line's slope and height, so vertices often fall near row boundaries. [Fixture measurements](fixture-metrics.json)

| Rule                | Frames differing of 120 | Pixels differing | Over 3 levels |
| ------------------- | ----------------------: | ---------------: | ------------: |
| Flipped frame       |                       3 |                3 |             0 |
| Row bias, as before |                      77 |            1,161 |         1,075 |

With the change, the fixture is byte-identical to projectM at all five checkpoints, and the comparison requires that. With the row bias, it differs at 16 pixels at frame 90 and 28 at frame 120.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The 111 importable originals whose `nWaveMode` is 7 and that do not draw dots were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 33 of them. [Replayed originals](affected.json)

| Measure                                                    |  Before |   After |
| ---------------------------------------------------------- | ------: | ------: |
| Originals matching at all five checkpoints                 |     527 |     527 |
| Passing checkpoints gained or lost                         |       — |  +2, −0 |
| Byte-identical checkpoints of all 541 importable originals |     736 |     757 |
| Mean RGB error over all 2,705 checkpoints                  | 0.17568 | 0.17454 |
| Mean RGB error over the 555 replayed checkpoints           | 0.19080 | 0.18525 |

_Geiss - Explosion 3_ fell from 0.30 to 0.007 at frame 60 and from 0.93 to 0.33 at frame 90, and passes both. At frame 120 it fell from 2.57 to 1.90, but 10.9% of its pixels still change.

Mean RGB error fell at 90 checkpoints and rose at 11. Twenty-one checkpoints became byte-identical, among them three of _Aderrasi - Bitterfeld (Crystal Border Mix)_, and none lost byte identity. Every checkpoint kept its pass or fail status except the two gained. Rises above 0.002 came only in the two _Vertigo_ presets and in _Rovastar + Flexi + Loadus + Geiss - Tone-mapped FractalDrop 4 [moebius edit]_, which rose from 0.060 to 0.069 at frame 60. Once a _Vertigo_ preset's feedback has diverged, its later error moves either way:

- _Vertigo - revisited_ fell from 6.42 to 4.92 at frame 30 and rose from 10.54 to 11.19 at frame 90;
- _Vertigo_ rose from 1.55 to 1.68 at frame 120, which it still passes.

## What remains

- Both _Vertigo_ presets now first differ from projectM at frame 5 or 6, at one to three pixels by at most 3 levels, and from frame 12 by more. This round did not trace them.
- _Geiss - Explosion 3_ is the one original left failing at a single checkpoint, frame 120.
- Fourteen originals still diverge: three first fail at frame 30, five at frame 60, five at frame 90 and one at frame 120.

## Next difference

_Geiss - Explosion 3_'s frame 120 was traced next. It came from [the noise dither's coordinate sum](../explosion-noise-dither/RESULTS.md), which now rounds as projectM does.

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/vertigo-warp-angle/corpus.json --select …
python3 verification/native/closeout.py verification/classic/vertigo-warp-angle/corpus.json "$BATCH"
```
