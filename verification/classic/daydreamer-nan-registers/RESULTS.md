# Daydreamer: a NaN kept in every equation block

_yin - 300 - Daydreamer_ failed from frame 60 against projectM 4.1.3 on the Apple M4 Pro, and no earlier round had traced it. It first differed at frame 1, at 48 pixels along the left edge, where projectM drew a short yellow segment and Mleko drew nothing. Drawing each part alone put the difference in custom wave 3, a thick additive spectrum line, and in nothing else. Its alpha fades in behind `q3`:

```
wave_3_per_point32=d=above(q3-sample,0)*below(q3-sample,t4)*(sample-q3)/t4;
wave_3_per_point33=d=sqrt(d)*(1-sqrt((sample-q3)/t4));
wave_3_per_point34=a=a*d;
```

Where a sample is below `q3`, `sample-q3` is negative, so `d` is the square root of a negative number: NaN. projectM's evaluator calls C's `sqrt`, stores the NaN in the register and multiplies it into `a`. Its colour modulo keeps the NaN, and the GPU lights those points. Mleko's evaluator replaced a NaN with 0 on every assignment outside per-pixel equations, so it drew them with alpha 0. A [previous round](../warp-domain/RESULTS.md) had already found that per-pixel registers keep a NaN, as projectM's do, and Mleko now keeps it in every equation block.

**_yin - 300 - Daydreamer_ now matches projectM at all five checkpoints**, byte for byte at four of them; at frame 30 one pixel differs by one level. A [fixture](../../fixtures/nan-wave-alpha.milk) that draws wave 3 alone matches projectM byte for byte at all 120 frames. Because any equation that produces a NaN could change, every importable original was replayed:

- 3 passing checkpoints gained and none lost;
- no other original's measurements changed;
- byte-identical checkpoints rose from 1003 to 1007, with none lost;
- mean RGB error over the corpus fell from 0.040359 to 0.037856.

The ledger now records **537 matches, 4 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 90 of Daydreamer: projectM, Mleko and the pixels that differ, before and after](original-frame-90.png)

_Frame 90 of yin - 300 - Daydreamer. Left: projectM. Middle: Mleko. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 89,765 pixels differing. Bottom: after, with none._

## Finding the wave

With only waves 0 to 2 enabled, or only the four shapes, the preset matched projectM at frames 1 to 3. With only wave 3 it differed at 58 pixels at frame 1, all dark in Mleko. At that frame `q3` is about 0.13, and Mleko's point data showed the first 67 of the wave's 512 points with a NaN alpha once NaN was kept. They lie at x = −1 to −0.93, which is columns 0 to 21: the segment projectM drew. Kept as NaN, the wave matched projectM apart from one pixel, by one level, at 17 frames. Those came from the border and the decayed feedback, not the wave: with the border off one remained, at frame 114, and with no decay none. The last point's position is also NaN, where `pow(1-sample,-.5)` is infinite, but it lights nothing.

## Fixture

The [fixture](../../fixtures/nan-wave-alpha.milk) is wave 3 alone, with no decay, no border and no per-pixel zoom. Its displacement is scaled by audio in the original; it is fixed at one, so the fixture depends on no signal. [Fixture measurements](fixture-metrics.json)

| Rule                       | Frames differing of 120 | Pixels differing | First differing frame |
| -------------------------- | ----------------------: | ---------------: | --------------------: |
| NaN kept, as now           |                       0 |                0 |                     — |
| NaN set to zero, as before |                     119 |           59,508 |                     1 |

The comparison requires byte identity at all five checkpoints.

## Production change

[eel.ts](../../../packages/mleko/src/eel.ts) now stores every assignment's value as computed, NaN included, and reads `below` of unordered operands as projectM does, in every block. Both rules held only for per-pixel equations, behind a flag that is removed. [legacy-preset.ts](../../../packages/mleko/src/legacy-preset.ts) no longer passes it.

A unit test checks that a frame equation keeps a NaN and that later statements read it, and that a custom wave's NaN alpha reaches its vertex data. It fails without the change. The test of unordered `below` and `above` now runs without the flag.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. All 541 importable originals were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for one of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      536 |      537 |
| Passing checkpoints gained or lost                         |        — |   +3, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1003 |     1007 |
| Mean RGB error over all 2,705 checkpoints                  | 0.040359 | 0.037856 |

| _Daydreamer_, frame | Before | After |
| ------------------: | -----: | ----: |
|                   1 |  0.010 |     0 |
|                  30 |  0.552 | 0.000 |
|                  60 |  1.993 |     0 |
|                  90 |  2.483 |     0 |
|                 120 |  1.733 |     0 |

## What remains

Four originals still diverge: one first fails at frame 60 and three at frame 90. They are _ORB - Inferno_, _ORB - Quicksand_, _martin - gentle happiness_ and _martin - mucus cervix_, and earlier rounds have traced each of them.

## Next difference

_martin - mucus cervix_ was retraced next: a product stored in a local is now held before a constant scales it, and it passes at frames 30 to 90. [A stored product held before a constant scales it](../mucus-stored-factor/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/roulette-beat-wave-rows/corpus.json --full
python3 verification/native/closeout.py verification/classic/roulette-beat-wave-rows/corpus.json "$BATCH"
```
