# Psychotic Roulette: thin custom lines on projectM's rows

After [a literal product's third lane and a held noise coordinate](../roulette-literal-lanes/RESULTS.md), _martin - Geiss - Psychotic Roulette_'s history copy differed at frame 11 where its beat wave landed on row 149 in Mleko and row 150 in projectM. The wave is custom wave 0, a thin additive line of 512 samples with smoothing 0.82, whose alpha the beat raises through `q22`:

```
wave_0_per_point9=x = .5 + xi/2;
wave_0_per_point10=y = .5 + yi/2;
wave_0_per_point12=a = q22/8;
```

projectM rasterizes into an OpenGL framebuffer whose first row is the bottom of the image. When a line's samples sit exactly on a row boundary, the GPU's tie rule then lights a different row from the one it lights in Mleko's top-down history. Thick custom lines, smoothed classic lines and shape fills were already drawn on projectM's rows. Thin custom lines were not. They are now.

**_Psychotic Roulette_ now matches projectM at all five checkpoints.** Its error at frame 90 fell from 32.919 to 0.006. A [fixture](../../fixtures/thin-custom-line-rows.milk) that draws the beat wave alone matches projectM byte for byte at all 120 frames. Replaying the 52 importable originals whose output changes, all those that draw a custom wave as a line:

- gained 3 passing checkpoints and lost none;
- byte-identical checkpoints rose from 949 to 1003, with none lost;
- mean RGB error fell at 143 checkpoints and rose at one, by 0.00006;
- mean RGB error over the corpus fell from 0.101518 to 0.040359.

The ledger now records **536 matches, 5 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 90 of Psychotic Roulette: projectM, Mleko and the pixels that differ, before and after](original-frame-90.png)

_Frame 90 of martin - Geiss - Psychotic Roulette. Left: projectM. Middle: Mleko. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 243,921 pixels differing, 228,245 of them by more than three levels. Bottom: after, with 4,011, none by more than three._

## Finding the row

The beat wave was drawn alone, with `q22` held at 1, on a warp that clears every frame and a composite that shows the history. Where the line is flat, projectM's two-row band, as the composite spreads it, sat on rows 199 and 200 at frame 79, and Mleko's on rows 198 and 199. From frame 2, the ends of some vertical segments stopped one row short in the same way. Drawing the line between two row flips, as thick custom lines already were, matched projectM at every pixel of every frame.

## Fixture

The [fixture](../../fixtures/thin-custom-line-rows.milk) is that copy of the beat wave. [Fixture measurements](fixture-metrics.json)

| Rule                    | Frames differing of 120 | Pixels differing | First differing frame |
| ----------------------- | ----------------------: | ---------------: | --------------------: |
| projectM's rows, as now |                       0 |                0 |                     — |
| Mleko's rows, as before |                      31 |              364 |                     2 |

The comparison requires byte identity at all five checkpoints.

## Production change

[legacy-gpu.ts](../../../packages/mleko/src/legacy-gpu.ts) draws every custom wave line, thin or thick, into the target that holds the history with its rows reversed, with y negated. Custom-wave dots keep their measured native cells. Consecutive custom lines, thin or thick, now form one run of flipped passes that copies the rows in and back once; before, a thin line between two thick ones split the run.

A unit test checks that thin and thick custom lines, additive or not, draw on the flipped rows and that custom-wave dots do not. It fails without the change. The test of consecutive waves now expects one run.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Comparing every original's import with and without the change found 52 importable originals whose output changes: all those that draw a custom wave as a line. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 40 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      535 |      536 |
| Passing checkpoints gained or lost                         |        — |   +3, −0 |
| Byte-identical checkpoints of all 541 importable originals |      949 |     1003 |
| Mean RGB error over all 2,705 checkpoints                  | 0.101518 | 0.040359 |

| _Psychotic Roulette_, frame |  Before | After |
| --------------------------: | ------: | ----: |
|                          30 |   0.334 | 0.021 |
|                          60 |   5.209 | 0.010 |
|                          90 |  32.919 | 0.006 |
|                         120 | 125.138 | 0.003 |

Most of the corpus mean's fall is Roulette's frame 120. _Rozzor & Unchained - Painful Plasma (Multi-Wave Mirrored Rage (Triangle Tweak))_ fell from 0.317 to 0.0006 at frame 60, and _Rozzor & StudioMusic - Vertigyny (Geiss Shape Mod)_ from 0.504 to 0 at frame 30. These now match byte for byte at all five checkpoints:

- _Eo.S. + Phat - chasers 18 hallway_
- _Eo.S. - glowsticks v2 04 music minimal_
- _Eo.S. - tumbler demon mix high fps Phat_edit_
- _ORB - Planetary Alignment_
- _ORB - Planetary Alignment Acid Burn_
- _Zylot - Crosshair Dimension (Light of Ages)_
- _martin - reflections on black tiles_
- _shifter + geiss - neon pulse (glow mix)_

The one rise was _yin - 300 - Daydreamer_ at frame 120, from 1.73329 to 1.73335, which still diverges for other reasons.

## What remains

Five originals still diverge: two first fail at frame 60 and three at frame 90. They are _ORB - Inferno_, _ORB - Quicksand_, _martin - gentle happiness_, _martin - mucus cervix_ and _yin - 300 - Daydreamer_. Roulette still differs by one to three levels at a few thousand pixels per checkpoint, which includes the single blue ties the previous round left.

## Next difference

_yin - 300 - Daydreamer_, which no round had traced, was traced next: Mleko replaced a NaN with zero outside per-pixel equations, and projectM keeps it. [A NaN kept in every equation block](../daydreamer-nan-registers/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/roulette-literal-lanes/corpus.json --select …
python3 verification/native/closeout.py verification/classic/roulette-literal-lanes/corpus.json "$BATCH"
```
