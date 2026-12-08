# Lightning: the darkened centre as projectM's triangle fan

_martin - lightning [Goody tunnel artifact tweak]_ fails from frame 90 against projectM 4.1.3 on the Apple M4 Pro. After the [third-lane change](../lightning-third-lane/RESULTS.md) a copy whose composite shows the history first differed at frame 10, at two pixels at the centre of the image, by one level. The difference came from `bDarkenCenter=1`, not from the warp shader.

projectM darkens the centre with a triangle fan of four triangles. Its alpha is 3/32 at the centre vertex and 0 at the four corners, and the GPU interpolates it across each triangle. Widmo computed the same alpha with a formula in the border pass's fragment shader. The two agree in exact arithmetic, but not in their last bits, and a blend near a half level rounds differently. Widmo now draws the same fan, with the alpha at its vertices, in its own pass on the rows projectM rasterizes.

The history copy now first differs at frame 14 instead of frame 10, as it does with the centre not darkened at all. _lightning_'s error fell at every checkpoint, at frame 90 from 6.263 to 2.776, but 5.6% of its pixels still change there, so it still fails from frame 90. A [fixture](../../fixtures/darkened-centre-fan.milk) matches projectM byte for byte at all 120 frames. Replaying the 36 importable originals that darken the centre gained no passing checkpoints and lost none:

- byte-identical checkpoints rose from 898 to 903;
- mean RGB error over the corpus fell from 0.116442 to 0.112915.

The ledger still records **532 matches, 9 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 60 of lightning's history copy: projectM, Widmo and the pixels that differ, before and after](history-frame-60.png)

_Frame 60 of a copy of lightning whose composite shows the history. Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 56,753 pixels differing. Bottom: after, with 25,487. The difference at the centre is gone; the rest starts at frame 14._

## Where the frames diverged

The history copy differed at frame 10 at (320,198) and (320,199): projectM 19, Widmo 18 in every lane. Copies that wrote one intermediate of the frame-10 warp showed:

- `ret1` matched at those pixels to 16 bits, and `ret` matched there to its last 8-bit step: the low bits `frac(ret*255)` agreed at every pixel but one elsewhere;
- the byte the warp wrote there, before the centre was darkened, was the same in both, 20 levels;
- with `bDarkenCenter=0`, the history copy matched projectM at every frame up to 13.

The earlier part of this trace measured the warp's intermediates around the centre, `rad`, `blur`, `dx`, `dy` and `zz`, and found single-pixel differences in their last bits, but no evaluation order that matched better than the current one. Those differences do not reach the history at frame 10; the darkened centre does.

## Production change

[legacy-gpu.ts](../../../packages/widmo/src/legacy-gpu.ts) draws the darkened centre as projectM's fan: a centre vertex at alpha `darken_center × 3/32` and four corners at alpha 0, 0.05 high and 0.05 × the aspect wide. [legacy.ts](../../../packages/widmo/src/legacy.ts) draws it between two row flips, on the rows projectM rasterizes, before the borders. The borders keep their pass. A preset that darkens the centre now costs two more full-screen copies per frame.

Drawn on Widmo's own rows, the fan left the fixture differing at 56 pixels on 4 frames. Each was a diagonal edge of the fan, mirrored top to bottom from projectM's. Negating the fan's vertical coordinate changed nothing, because the fan is symmetric; the rows it is drawn on did.

A unit test checks that a preset that darkens the centre, by its setting or by `darken_center` in its per-frame equations, draws the fan between two row flips before the borders, and that a preset with borders alone does not. It fails without the change, and when the fan is drawn on Widmo's rows.

## Regression fixture

The [fixture](../../fixtures/darkened-centre-fan.milk) fills the image with a flat colour that changes every frame, from `q1` to `q3`, darkens the centre, and shows the history. [Fixture measurements](fixture-metrics.json)

| Rule                                | Frames differing of 120 | Pixels differing | Over 3 levels | Checkpoints differing |
| ----------------------------------- | ----------------------: | ---------------: | ------------: | --------------------: |
| Fan on projectM's rows, as projectM |                       0 |                0 |             0 |                  none |
| Fan on Widmo's rows                 |                       4 |               56 |             0 |                  none |
| Alpha from a formula, as before     |                      21 |              279 |             0 |                    30 |

The comparison requires byte identity at all five checkpoints.

## Lightning's history copy

| Frame | Pixels differing, before |   After |
| ----: | -----------------------: | ------: |
|    30 |                    5,649 |   1,379 |
|    60 |                   56,753 |  25,487 |
|    90 |                  155,558 |  92,241 |
|   120 |                  234,581 | 199,505 |

The first differing frame moved from 10 to 14.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The 36 importable originals that set `bDarkenCenter=1` or assign `darken_center` in their per-frame equations were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 24 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      532 |      532 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |      898 |      903 |
| Mean RGB error over all 2,705 checkpoints                  | 0.116442 | 0.112915 |
| Mean RGB error over the 180 replayed checkpoints           | 0.120796 | 0.067793 |

Mean RGB error fell at 64 checkpoints and rose at one, at frame 60 of _BrainStain-Blackwidow_, from 0.003023 to 0.003264. _Bmelgren - Pentultimate Nerual Slipstream (Tweak 2)_ became byte-identical at frames 30 and 60, _Rovastar - Sunflower Passion (Simple Mix)\_phat+Eo.S. werid\_angle\_mix_ at 90 and 120, and _Bmelgren & Krash - Rainbow Orb Peacock (Lonely Signal Gone Mad Mix)_ at 120.

| _lightning_, frame | Before | After |
| -----------------: | -----: | ----: |
|                 30 |  0.029 | 0.005 |
|                 60 |  0.890 | 0.295 |
|                 90 |  6.263 | 2.776 |
|                120 | 14.197 | 8.788 |

At frame 90 the share of pixels that change fell from 13.3% to 5.6%, still above the 3% the comparison allows.

## What remains

_lightning_ still fails from frame 90. Its history copy now first differs at frame 14, outside the darkened centre. Nine originals still diverge: four first fail at frame 60 and five at frame 90.

## Next difference

The history copy's frame-14 difference, in the warp's displaced sample, was traced next and led to no change. [The displaced sample at frame 14](../lightning-sample-coordinate/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/lightning-third-lane/corpus.json --select …
python3 verification/native/closeout.py verification/classic/lightning-third-lane/corpus.json "$BATCH"
```
