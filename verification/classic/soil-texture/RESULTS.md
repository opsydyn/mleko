# The cells image as projectM loads it

Nine originals sample the one image in the reference's texture directory, _cells.jpg_, either by name or as a random texture. All nine passed, but only one of their 45 checkpoints was byte-identical. _Flexi - cell tissue_ draws the image alone, and Widmo was one level brighter at 257,774 of the 271,987 channel values that differed at frame 1. projectM loads every image from disk through SOIL, which multiplies each colour channel by its alpha even when the image is opaque. It computes `(c*255 + 128) >> 8`, which takes a level from every value of 128 and above. projectM also decodes the JPEG with `stb_image`, whose output differs from Chrome's at 10,940 of the image's 196,608 channel values. Widmo now bundles the image exactly as projectM holds it.

**Four of the nine are now byte-identical at all five checkpoints**, and the other five are within 0.003 at every checkpoint. Their byte-identical checkpoints rose from 1 to 23. _ORB - Nova Sunrise_'s mean RGB error at frame 30 fell from 2.138 to 0.0002, and _Rovastar - Ritual Halostar_'s at frame 120 from 0.989 to 0.003. Across the corpus, byte-identical checkpoints rose from 1020 to 1042 and mean RGB error fell from 0.021061 to 0.013797.

The ledger still records **539 matches, 2 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 1 of cell tissue: projectM, Widmo and the channels that differ, before and after](frame-1-differences.png)

_Frame 1 of Flexi - cell tissue. Left: projectM. Middle: Widmo. Right: pixels whose channels differ, redder where more channels are a level brighter in Widmo and bluer where more are darker. Top: before, with 271,987 channel values differing. Bottom: after, with none._

## projectM's load

`TextureManager::LoadTexture` calls `SOIL_load_OGL_texture` with `SOIL_LOAD_RGBA` and `SOIL_FLAG_MULTIPLY_ALPHA`. SOIL2's multiply replaces each colour channel `c` with `(c*a + 128) >> 8`. With `a = 255` that is `c − 1` for every `c` from 128 to 255 and `c` below 128. Of the image's 196,608 channel values, 66,256 lose a level. Widmo decoded the JPEG with `createImageBitmap` and sampled it unchanged.

## Separating the two causes

Widmo rendered _cell tissue_ for 120 frames with each of four versions of the image in place of its own:

| Image Widmo samples                       | Frame 1 | Frame 60 | Frame 120 |
| ----------------------------------------- | ------: | -------: | --------: |
| Chrome's decode, as before                |  0.3568 |   0.3508 |    0.3496 |
| `stb_image`'s decode                      |   0.335 |    0.331 |     0.327 |
| Chrome's decode with SOIL's multiply      |   0.066 |    0.066 |     0.067 |
| `stb_image`'s decode with SOIL's multiply |       0 |        0 |         0 |

The last matched projectM byte for byte at all 120 frames. SOIL's multiply accounts for most of the error, and the decoder for the rest.

## Production change

[`soil.c`](soil.c) links the `stb_image` vendored in projectM 4.1.3's SOIL2, applies SOIL's multiply and writes the result as an RGB PNG. Widmo's [catalog](../../../packages/widmo/src/milk-shader.ts) now binds [`packages/widmo/textures/cells.png`](../../../packages/widmo/textures/cells.png), which `soil.c` wrote from `cells.jpg`. A PNG decodes to the same values in every browser, so no JPEG decoder is involved. The PNG lives outside `packages/widmo/assets` because projectM scans that directory recursively for images, and a second _cells_ there would be another candidate. The original `cells.jpg` stays there as the reference's input.

## Fixture

The [fixture](../../fixtures/soil-texture.milk) is _Flexi - cell tissue_, unchanged. A browser test compares Widmo's frame 1 with [projectM's](fixture/1.png) and requires every channel value to be equal. It passes with the change and fails without it, at 271,987 values. The test that loads a missing image now pins the PNG's SHA-256. [Fixture measurements](fixture-metrics.json)

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The nine importable originals whose translation binds the image were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. No other original's translation changes. [Replayed originals](affected.json)

| Measure                                                    |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Originals matching at all five checkpoints                 |      539 |      539 |
| Passing checkpoints gained or lost                         |        — |   +0, −0 |
| Byte-identical checkpoints of all 541 importable originals |     1020 |     1042 |
| Mean RGB error over all 2,705 checkpoints                  | 0.021061 | 0.013797 |

| Original                                  | Worst checkpoint before |  After |
| ----------------------------------------- | ----------------------: | -----: |
| _ORB - Nova Sunrise_                      |                   2.160 | 0.0002 |
| _Rovastar - Ritual Halostar_              |                   0.989 | 0.0026 |
| _Geiss - Drop Shadow 1_                   |                   0.515 | 0.0022 |
| _Flexi - mindblob 2.0_                    |                   0.370 |      0 |
| _Stahlregen & Flexi + Geiss - Tiger No.5_ |                   0.365 |      0 |
| _Flexi - cell tissue_                     |                   0.357 |      0 |
| _flexi - moebius transformation_          |                   0.347 | 0.0001 |
| _Krash + Geiss + martin - War Machine_    |                   0.219 |      0 |
| _Geiss + Flexi + Martin - disconnected_   |                   0.143 | 0.0028 |

## What remains

Images a user supplies would still be decoded by the browser and sampled unmultiplied. Widmo binds only its own catalog today, so none reach a shader.

## Next difference

The passing original with the most remaining error, _Redi Jedi - i dont think those were portabello mushrooms_, was traced next. Its init equations read `time`, which projectM holds at the clock of the preset's load, a frame before the first, and Widmo left at 0. [Init equations on projectM's clock at load](../init-clock/RESULTS.md)

## Reproduce the comparison

```sh
cc -O2 soil.c "$SOIL2/etc1_utils.c" -I"$SOIL2" -o soil && ./soil ../../../packages/widmo/assets/cells.jpg cells.png
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/inferno-line-quad/corpus.json --select '/(?:Flexi - cell tissue|…)\.milk$'
python3 verification/native/closeout.py verification/classic/inferno-line-quad/corpus.json "$BATCH"
```

`$SOIL2` is `libprojectM/vendor/SOIL2` in the projectM 4.1.3 source.
