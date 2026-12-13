# Gentle happiness: centered-spiro lines drawn in projectM's flipped frame

_martin - gentle happiness_ failed from frame 90 against projectM 4.1.3 on the Apple M4 Pro, with mean RGB error 6.229 at frame 90 and 12.436 at frame 120. Its composite first differed at frame 3, at one pixel by one level. A copy whose composite shows the history first differed at frame 35, at two pixels by more than three levels, and from there the feedback spread the difference over most of the image.

The preset draws one classic wave, in mode 2: a centered spiro line. projectM rasterizes into a framebuffer whose rows run the other way. Earlier rounds found that its smoothed classic lines and its custom-wave lines then light a different row or column where a line meets a pixel boundary exactly, and Mleko draws those between two row flips. Mleko drew centered-spiro lines unflipped, with two biases [measured on endpoints](../spiro-endpoints/RESULTS.md) instead: one for a vertex on a row boundary and one for an endpoint on the boundary of a pixel's coverage diamond. Those biases did not cover a line crossing a row midway between two pixel centres. Mleko now draws centered-spiro lines between the same two row flips, without the biases.

**_gentle happiness_ now matches projectM at all five checkpoints, with mean RGB error at most 0.00025.** At frame 120 its error fell from 12.436 to 0.00018, and 86 pixels differ, none by more than three levels. Its history copy is byte-identical to projectM at all 120 frames. A [fixture](../../fixtures/spiro-corner-tie.milk) matches projectM byte for byte at all 120 frames. Replaying the 44 importable originals that draw a centered-spiro line:

- gained 2 passing checkpoints and lost none;
- mean RGB error fell at 49 checkpoints and rose at none;
- byte-identical checkpoints rose from 1011 to 1019;
- mean RGB error over the corpus fell from 0.029664 to 0.022662.

The ledger now records **539 matches, 2 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 120 of gentle happiness: projectM, Mleko and the pixels that differ, before and after](original-frame-120.png)

_Frame 120 of martin - gentle happiness. Left: projectM. Middle: Mleko. Right: the pixels that differ, grey by 1 to 3 levels, red by more, each drawn three pixels wide. Top: before, with 227,105 pixels differing, 156,924 of them by more than three levels. Bottom: after, with 86, none by more than three._

## Finding the wave

The history copy with the classic wave's alpha set to zero matched projectM at all of its first 60 frames, so the wave caused the difference. Drawn alone, on a warp cleared every frame, the wave differed at frames 35, 41, 47, 53 and 59 of the first 60, at two pixels each. At frame 35, projectM lit (417, 71) and (418, 71) by five levels each; Mleko lit (418, 71) by ten and (417, 71) not at all. Frame 41 is the same crossing mirrored across the image, at (221, 71) and (222, 71).

A separate build of projectM was patched to write each classic-wave vertex it draws. Its frames were byte-identical to the reference build's at all 60 frames captured. At every one of 120 frames, all 959 vertices it drew equalled Mleko's in x and in y with the sign reversed, which is the flipped frame. The difference is therefore in rasterization alone. At frame 35, the segment through those pixels runs from window position (418.375, 70.057) to (417.867, 72.002), and crosses the centre of row 71 at x = 417.998. That is within 1/256 pixel of the boundary between columns 417 and 418.

Drawing the wave between two row flips, with neither bias, made the wave-only render and the history copy match projectM at every frame. The [spiro-row-tie fixture](../../fixtures/spiro-row-tie.milk), which checks two endpoints the diamond bias was introduced for, still matches projectM at all 120 frames. The endpoint sweeps and orientation masks behind that bias were not replayed.

## Fixture

The [fixture](../../fixtures/spiro-corner-tie.milk) draws _gentle happiness_'s classic wave alone, in a brighter colour and at full alpha, on a warp cleared every frame, with a composite that shows the history. Its wave alpha follows the volume, as in the original, so frames 90 and 120 are blank. Under the previous rule it differs at frames 35 to 77, every sixth frame, and at no checkpoint. A browser test therefore compares every RGB byte at frames 35 and 41 with projectM's frames, kept in [fixture](fixture), as well as the five checkpoints. [Fixture measurements](fixture-metrics.json)

| Rule                           | Frames differing of 120 | Pixels differing | First differing frame |
| ------------------------------ | ----------------------: | ---------------: | --------------------: |
| Flipped rows, as now           |                       0 |                0 |                     — |
| Row and diamond biases, before |                       8 |               48 |                    35 |

| _gentle happiness_ history copy | Frames differing of 120 | Pixels differing | First differing frame |
| ------------------------------- | ----------------------: | ---------------: | --------------------: |
| Before                          |                      86 |        3,929,996 |                    35 |
| After                           |                       0 |                0 |                     — |

## Production change

In [legacy-gpu.ts](../../../packages/mleko/src/legacy-gpu.ts), a centered-spiro line strip now draws into the flipped-rows target and negates its clip y, as smoothed classic lines and custom-wave lines do. The row bias from `waveformRasterY` and the diamond-boundary shift are removed from that path. Centered-spiro dots keep their measured cells.

A unit test checks that a centered-spiro line, thin or thick, draws flipped and without either bias, and that dots and derivative lines are unchanged. It fails without the change. The browser test above fails at frames 35 and 41 without it.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Comparing every original's translated stages and frame-data size with and without the change found 44 importable originals whose output changes: all those that draw a classic wave in mode 2 or 3 as a line. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 18 of them. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      538 |      539 |
| Passing checkpoints gained or lost                         |        — |   +2, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1011 |     1019 |
| Mean RGB error over all 2,705 checkpoints                  | 0.029664 | 0.022662 |

| _gentle happiness_, frame | Before |   After |
| ------------------------: | -----: | ------: |
|                        30 |  0.000 |   0.000 |
|                        60 |  0.112 | 0.00025 |
|                        90 |  6.229 | 0.00013 |
|                       120 | 12.436 | 0.00018 |

These checkpoints became byte-identical: _fiShbRaiN - psychotic meltdown_ at frame 120, _Unchained - Jaded Emotion_ at 30 and 60, _Reenen - phoenix_ at 1, _Illusion - Dance Of The Planets_ at 1, _BrainStain-Blackwidow_ at 90, _BrainStain-re entry_ at 60 and _Geiss - Inkblot_ at 120.

## What remains

Two originals still diverge, both first failing at frame 90: _ORB - Inferno_ and _ORB - Quicksand_.

_gentle happiness_'s composite still differs at 116 of 120 frames, at 8,913 pixels in all and none by more than three levels, from one pixel at frame 3. Its history copy matches at every frame, so these differences arise in the composite shader.

## Next difference

_ORB - Inferno_ was traced next. Its first difference is the antialiased coverage of motion-vector lines drawn at an alpha of 894, where one red level is a coverage step of 4.4×10⁻⁶; no fix was found. [Motion-vector coverage at an alpha of 894](../inferno-motion-coverage/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/mucus-roam-vectors/corpus.json --select …
python3 verification/native/closeout.py verification/classic/mucus-roam-vectors/corpus.json "$BATCH"
```
