# Init equations on projectM's clock at load

_Redi Jedi - i dont think those were portabello mushrooms_ passed against projectM 4.1.3, but it carried the most error of any passing original: 2.320 at frame 60. Its first difference was at frame 1, in the outer border. The border's hue and alpha grow with `time − lbbtime`, and its init equations set `lbbtime = time`. projectM runs init equations when it loads the preset, between frames, with the clock as it stands then. In the reference harness that reads 1/60, a frame before the first rendered frame. Mleko gave its init equations no clock at all, so `lbbtime` was 0, `phase` was twice projectM's, and every border drawn after that had a slightly different colour. Mleko's init equations now see the clock and frame inputs projectM holds at load.

**Frame 1 of _portabello mushrooms_ is now byte-identical, and its error at frame 60 fell from 2.320 to 0.0013.** Byte-identical checkpoints across the corpus rose from 1042 to 1043, and mean RGB error over the corpus fell from 0.013797 to 0.010973.

The ledger still records **539 matches, 2 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 60 of portabello mushrooms: projectM, Mleko and the pixels that differ, before and after](frame-60-differences.png)

_Frame 60 of Redi Jedi - i dont think those were portabello mushrooms. Left: projectM. Middle: Mleko. Right: pixels that differ, red where Mleko is brighter and blue where it is darker, at full colour from four levels. Top: before, with 255,983 pixels differing, by up to 9 levels. Bottom: after, with 977 differing, each by one level._

## Reading the values

The preset has no shaders. Its frame equations set the outer border's colour from a hue, `hue = mtime*.01 + phase*.5`, and its alpha from `.3 + phase*.6`. `phase` is `(time − lbbtime)*(60/avgbeatrate)*const`, clamped to 0 to 1, and `lbbtime` moves to `time` on each detected beat. At frame 1, projectM's border was a level greener and a level less blue than Mleko's at the 2,819 pixels that differed.

A copy of the preset gained a composite shader that writes frame-equation values bit-exactly through `q` variables, each at two scales. At the first rendered frame:

| Value     |     projectM |        Mleko |
| --------- | -----------: | -----------: |
| `time`    | 0.0333333351 | 0.0333333351 |
| `lbbtime` | 0.0166666675 |            0 |
| `ph`      | 0.0100000007 | 0.0200000014 |
| `frame`   |            0 |            0 |
| `fps`     |           60 |           60 |
| `mtime`   |     150.2227 |     150.2227 |

`mtime`, which the init equations also set, and the audio values agreed. Only `lbbtime` and the values that follow from it differed.

## projectM's load

`MilkdropPreset::CompileCodeAndRunInitExpressions` loads the frame state, `PerFrameContext::LoadStateVariables`, from the render context of the moment and then runs the init code. That state includes `time`, `frame`, `fps`, `progress`, the mesh size, the viewport and the audio values. Wave and shape init code first load `time`, `frame`, `fps`, `progress` and the audio values the same way. The reference harness's time keeper adds 1/60 when it is constructed and again on each frame, so the clock reads 1/60 when the preset loads and 2/60 at the first rendered frame. No frame has been counted yet, and no audio has been analysed.

## Production change

In [legacy.ts](../../../packages/mleko/src/legacy.ts), the frame equations' init context now holds `time` one frame before the fixture clock's first frame, `frame` 0, `fps` 60, `progress` 0, the 32×24 mesh and silent audio. In [legacy-geometry.ts](../../../packages/mleko/src/legacy-geometry.ts), the wave and shape init contexts receive the same inputs. Under a track, whose clock starts with the track, the init clock is 0.

A unit test runs init equations that copy `time`, `frame`, `fps`, `meshx`, `meshy` and the audio into `q` variables and checks them against projectM's load. It fails without the change, where `time`, `fps` and the mesh read 0.

## Fixture

The [fixture](../../fixtures/init-clock.milk) is _portabello mushrooms_, unchanged. A browser test compares Mleko's frame 1 with [projectM's](fixture/1.png) and requires every pixel to be equal. It passes with the change and fails without it, at 2,819 pixels. [Fixture measurements](fixture-metrics.json)

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Four originals' init equations name a frame input: _portabello mushrooms_ and _Mstress - Acoustic Nerve Impulses_ read `time`, and _yin - 160 - Controversial_ and _yin - 051 - Van Gogh's nightmare_ assign `time` or `frame`, which the next frame overwrites. They were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Only _portabello mushrooms_ changed. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      539 |      539 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1042 |     1043 |
| Mean RGB error over all 2,705 checkpoints                  | 0.013797 | 0.010973 |

| Frame | _portabello mushrooms_ before |  After |
| ----: | ----------------------------: | -----: |
|     1 |                         0.007 |      0 |
|    30 |                         1.422 | 0.0006 |
|    60 |                         2.320 | 0.0013 |
|    90 |                         2.138 | 0.0013 |
|   120 |                         1.760 | 0.0031 |

## What remains

From frame 2, a few pixels of _portabello mushrooms_ differ by one level, 977 at frame 60, scattered through the warped feedback. Wave init equations would also see the `q` values projectM's frame init leaves, which Mleko does not pass; the one original that reads them, _shifter - liquid circuitry_, reads `q5` before anything sets it, so both renderers see 0.

## Next difference

_Goody - Vertigo_, the passing original with the most remaining error, was traced next. Its whole difference comes from one texel of the first blur texture at frame 70, one level apart near the bottom edge, which its warp and feedback spread over the image. The arithmetic that decides that texel was not found. [One blur texel](../vertigo-blur/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/soil-texture/corpus.json --select '/(?:Redi Jedi - i dont think those were portabello mushrooms|…)\.milk$'
python3 verification/native/closeout.py verification/classic/soil-texture/corpus.json "$BATCH"
```
