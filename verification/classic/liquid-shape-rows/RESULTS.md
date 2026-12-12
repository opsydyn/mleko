# Liquid circuitry: untextured shapes on projectM's rows

After the [sampled-compound change](../liquid-sampled-compound/RESULTS.md), every value of _shifter - liquid circuitry_'s warp matched projectM at frames 4 and 5, but its history copy still first differed at frame 5. At (242,76), blue was 128 in projectM and 129 in Widmo. With the preset's additive shape disabled, the history matched at every frame, so the difference was drawn by the shape.

The shape is an 84-sided additive fan, blue 0.2 and alpha 0.6 at its centre and 0 at its rim. Drawn alone on black, it differed from projectM at 17 pixels over 120 frames, at most one or two a frame, each by one level, in both directions. These are blends that land on a half level, where the row the GPU rasterizes on decides which way they round. Widmo already draws textured shapes, the darkened centre and smoothed lines in projectM's bottom-up rows. It drew untextured fills top-down. They now share those rows, and the shape matches byte for byte.

**Byte-identical checkpoints rose from 908 to 949, and none was lost.** Replaying the 191 importable originals whose untextured shapes change:

- gained no passing checkpoints and lost none;
- 7 originals now match projectM byte for byte at all five checkpoints, and 23 gained at least one;
- mean RGB error over the corpus fell from 0.101988 to 0.101760.

The ledger still records **534 matches, 7 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 30 of blarfff: projectM, Widmo and the pixels that differ, before and after](original-frame-30.png)

_Frame 30 of martin + suksma + fed + goody and others - blarfff [Zebra puke mash-up by Stahlregen]. Left: projectM. Middle: Widmo. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 8,307 pixels differing. Bottom: after, with none._

## The shape alone

A copy of _liquid circuitry_ with its wave disabled, a warp that clears the image and a composite that shows the history compares the shape drawn alone on black at every frame. With Widmo's rows it differed at frames 4, 5, 12, 31, 37, 39, 43, 45, 57, 61, 65, 78 and 94, by one level each time. At frame 5 the pixel was (242,76), blue 23 in projectM and 24 in Widmo, the same pixel where the history copy differed. Drawn on projectM's rows it matched at all 120 frames.

## Fixture

That copy differs only between the checkpoints, so the [fixture](../../fixtures/additive-shape-fan.milk) draws the shape as 48 instances at different phases of its path. [Fixture measurements](fixture-metrics.json)

| Rows               | Frames differing of 120 | Pixels differing | First differing frame | At frames 30, 60, 120 |
| ------------------ | ----------------------: | ---------------: | --------------------: | --------------------: |
| projectM's, as now |                       0 |                0 |                     — |               0, 0, 0 |
| Widmo's, as before |                      80 |              348 |                    11 |              7, 18, 3 |

None of those pixels differs by more than three levels. The comparison requires byte identity at all five checkpoints.

## Production change

[legacy-gpu.ts](../../../packages/widmo/src/legacy-gpu.ts) draws an untextured shape's fill between two row flips, as textured fills already were. [legacy-geometry.ts](../../../packages/widmo/src/legacy-geometry.ts) copies the rows in before a run of passes on flipped rows and back after it. An interleaved shape with fills that switch between textured and untextured now puts both fills in one run. The copies had been gated separately, the copy in on the first fill and the copy back on the last. An instance that drew only the untextured fill would then have copied the rows in and never back, losing the fill. Both copies now run when any fill in the run draws.

A unit test checks that untextured fills, additive or not, are drawn on flipped rows, and the stages of a scene with one. Another checks the copies of an interleaved shape: both instances copy around a run that holds both fills, and fills separated by an outline copy only for the instance that draws them. Each fails without its change. Three tests that found the fill as the first stage with a vertex range now skip the copies.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Comparing every original's import with and without the change, with the checkouts' asset paths made equal, found 191 importable originals whose output changes: all those that draw an untextured shape. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 98 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      534 |      534 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |      908 |      949 |
| Mean RGB error over all 2,705 checkpoints                  | 0.101988 | 0.101760 |
| Mean RGB error over the 955 replayed checkpoints           | 0.224241 | 0.223598 |

Mean RGB error fell at 226 checkpoints and rose at 7, by at most 0.0057, at frame 120 of _Rovastar + Flexi + Loadus + Geiss - Tone-mapped FractalDrop 4 [moebius edit]_. These now match byte for byte at all five checkpoints:

- _Benski - Atom Smasher_
- _Flexi - mindblob [shiny mix]_
- _Martin - liquid arrows_
- _Rovastar - Cerebral Parasites (Attack Mix)_
- _Unchained vs Rovastar vs Zylot - Tripmaker (Trip machine)_
- _Zylot & Idiot - Face BDRV et AL rmx ketama mix_
- _Zylot - Funnels_

_liquid circuitry_'s checkpoints did not change: its shape's differences fade before them, and the error at frames 60 to 120 comes from a later difference.

## What remains

Seven originals still diverge: three first fail at frame 60 and four at frame 90. _liquid circuitry_'s history copy now matches projectM through frame 21. At frame 22, at (190,397) and (221,397), green is 160 in projectM and 0 in Widmo. Green is the preset's cellular layer: the warp sets `ret.y = floor(test*1.8)*q1` where a cell's neighbours, read through `sampler_pw_main`, add up above zero and the cell itself is empty. Widmo did not light those two cells.

## Next difference

The frame-22 cells were traced next: Metal had reassociated the neighbour sum, and projectM keeps its source order. [A running sum kept in source order](../liquid-accumulated-sum/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/liquid-sampled-compound/corpus.json --select …
python3 verification/native/closeout.py verification/classic/liquid-sampled-compound/corpus.json "$BATCH"
```
