# Free to Feel: video echo passes and motion-vector counts

_Unchained - Free to Feel (Valium Remix)_ now matches projectM 4.1.3 on the Apple M4 Pro at all five checkpoints, and passes all 120 consecutive frames. After the [outline correction](../girlie-shape-outlines/RESULTS.md) it failed only at frame 90, where 140,005 pixels differed. Two separate causes explain it:

- **Video echo passes.** projectM draws the classic display in additive passes into an eight-bit target. Widmo rounded each pass separately and summed the results, with ties to even, which left 435 border pixels a level off at frame 1.
- **Motion-vector counts.** projectM caps the motion-vector counts after taking their whole parts. Widmo capped the values themselves, which moved every motion vector at the three frames where the preset's `mv_y` lay between 48 and 49.

Widmo now follows projectM in both. Over 120 frames, the preset's differing pixels fell from 5.6 million to 429,185.

Replaying all 541 importable originals gained one checkpoint and lost none:

- byte-identical checkpoints rose from 537 to 721;
- mean RGB error over the corpus fell from 0.18382 to 0.18185.

The ledger now records **526 matches, 15 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

![Frame 90 of Free to Feel: projectM, Widmo before and Widmo after, with the pixels that differ](frame-90.png)

_Frame 90. Top: projectM, Widmo before the motion-vector change, Widmo after it. Bottom: the pixels that differ from projectM, in grey by 1 to 3 levels and in red by more. Before: 140,005 pixels, 81,862 of them by more than 3 levels. After: 3,877, with 63 by more than 3._

## Where the frames diverged

The preset has no composite shader, so projectM shows it through its classic display, `VideoEcho`. The display mixes the image with a copy reflected through the centre (`fVideoEchoAlpha=0.5`, orientation 3) and redraws it while the gamma lasts.

At frame 1 the warped image matched projectM byte for byte. The displayed frame did not: 435 pixels on the border were a level off, such as green 236 where projectM wrote 235.

After the display change, the error series still jumped at frames 29, 89 and 104 and then decayed over about 15 frames. Frame 89 is checkpoint 90. [Frame trace](trace.json)

| Frame | Pixels differing | Over 3 levels |
| ----: | ---------------: | ------------: |
|    28 |            1,289 |            56 |
|    29 |           59,849 |        22,069 |
|    88 |            4,665 |            56 |
|    89 |          131,339 |        85,445 |
|   104 |          140,151 |        42,407 |

These jumps are not caused by randomness or audio:

- The preset draws `rand(3)` when its `pulse` wraps, and `rand(10)` for each vertex. A copy with both replaced by constants jumped the same way.
- projectM's traced `bass_att` equals Widmo's to the bit.

A map of the difference at the jump showed the motion-vector grid moved across the whole image. The preset sets `mv_x` from `beat` and `mv_y` from `pulse`, and both pass through MilkDrop's caps of 64 and 48. Frames 29, 89 and 104 are the only frames where either lies between its cap and the next whole number: `mv_y` is 48.22, 48.25 and 48.56.

## projectM's display passes

`VideoEcho.cpp` draws the image as a triangle strip:

- Each corner's colour is `gamma × mix × shade`. The four corner shades come from sines of the time, scaled so the brightest channel is 1, then mapped to between 0.5 and 1.
- The fragment multiplies that colour by the texel.
- With an echo, the plain image is drawn with a mix of 1 − α and the reflected one with α. Each is drawn once, then redrawn `trunc(gamma − 0.0001)` more times, the last redraw with the remaining fraction of the gamma.
- Without an echo, the plain image is drawn `trunc(gamma − 0.0001) + 1` times.
- The first pass replaces the target, and later passes add to it.

Two probes measured the rounding on the reference GPU. Each wrote known levels with a warp shader (`ret = (frame - 1 + offset)/255`) and showed them through the echo at α 0.5:

| Probe          | Levels written | Pixels differing over 120 frames, before | After |
| -------------- | -------------- | ---------------------------------------: | ----: |
| From level 0   | 0 to 118       |                                  640,201 |    29 |
| From level 136 | 136 to 254     |                                1,280,628 |   102 |

A float written to the eight-bit target takes the nearest level, and an exact half rounds up. A later pass reads the stored level back as a float, adds its own colour in float32, and is rounded again on writing. All 35 measured ties fit this. Rounding each pass on its own and summing, as Widmo did, does not fit them.

## Production change

The classic display now draws projectM's passes in one fragment, each added to the previous result as the eight-bit target would hold it:

- `written` rounds half up to a level and reads that level back as `k/255` rounded once.
- The corner shades are computed on the CPU in projectM's float32 steps and passed in storage. The vertex stage gives each pass its `gamma × mix × shade` colour.
- A `modf` observer keeps Metal from fusing a pass's product into the sum.
- The brighten, darken and solarize filters round with `written` too.

[Classic display](../../../packages/widmo/src/classic-display.ts)

The motion-vector stage caps each count only when its whole part passes 64 or 48, as projectM's `MotionVectors.cpp` does. A value of 48.48 therefore keeps 48 rows spread over 48.48 cells, as projectM draws them. [Motion-vector stage](../../../packages/widmo/src/legacy-gpu.ts)

Unit tests:

- `displayPasses` is checked against projectM's loops, including a gamma of 3.00005, which projectM draws as three passes.
- The emitted `motionCount` function is checked at, below and above both caps.
- Comparing the value rather than its whole part fails the motion-count test.

## Regression fixtures

Each mutation was rebuilt and replayed against projectM at the five checkpoints. [Fixture measurements](fixture-metrics.json)

**[Motion-vector divert](../../fixtures/motion-vector-divert.milk).** The counts grow so that `mv_x` passes 64 and `mv_y` passes 48 between checkpoints 30 and 120. With the change, 0 to 392 pixels per checkpoint differ by more than 3 levels. Capping the values instead moves 39,146 to 78,583 from frame 60. The comparison allows at most 500.

**[Video echo ties](../../fixtures/video-echo-ties.milk).** This is the probe from level 136. With the change, at most 6 pixels differ at any checkpoint. Two mutations each move about 128,000 pixels by a level at frame 1:

- rounding ties to even;
- rounding each pass on its own and summing.

The mean error stays under the corpus tolerance for both, so the comparison allows at most 10 differing pixels.

Removing the `modf` observer moves at most 8 fixture pixels, so the fixture barely distinguishes it.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The display draws every original without a composite shader, so all 541 that import were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. The replay ran in five batches, each starting from the previous batch's ledger. Measurements changed for 284 originals. [Replayed originals](affected.json)

| Measure                                                    |  Before |   After |
| ---------------------------------------------------------- | ------: | ------: |
| Originals matching at all five checkpoints                 |     525 |     526 |
| Passing checkpoints gained or lost                         |       — |  +1, −0 |
| Byte-identical checkpoints of all 541 importable originals |     537 |     721 |
| Mean RGB error over all 2,705 checkpoints                  | 0.18382 | 0.18185 |

_Free to Feel_ gained frame 90, where its error fell from 2.99 to 0.007. Its frame 30 fell from 0.44 to 0.004. Other large falls:

- _Unchained & Rovastar - Xen Traffic_, frame 60: from 0.46 to 0.002;
- _TEcHNO & SandStorm - Psychodelic Highway_, frame 1: from 0.33 to byte identity.

Mean RGB error fell at 993 checkpoints and rose at 25, by at most 0.0000065, which is two channel levels in the whole frame. 187 checkpoints became byte-identical. Three lost byte identity, by one or two channel levels:

- _Idiot - 9-7-02_ at frame 30;
- _Rovastar - Hallucinogenic Pyramids (Beat Time Mix)_ at frames 1 and 30.

## What remains

- At frame 1 of _Free to Feel_, 15 pixels at columns 278, 361 and 366 still differ by one level in red or blue.
- The video echo fixture keeps at most 6 differing pixels per checkpoint.
- The motion-vector fixture keeps up to 392 pixels over 3 levels where vectors cross the image's moving texture. Those are differences in vector placement or length that this round did not trace.

## Next difference

_Flexi - mindblob 2.0 [stahlregens glass texture garden mix]_ was the one original left failing at a single checkpoint, frame 120. It now matches: [a product in a compound sum with a literal](../mindblob-compound/RESULTS.md).

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --full --baseline verification/classic/girlie-shape-outlines/corpus.json
python3 verification/native/closeout.py verification/classic/girlie-shape-outlines/corpus.json "$BATCH"
```
