# Liquid Beats and the wave's float32 alpha

Over 120 consecutive frames, _Geiss - Liquid Beats (janky ripple warp reflecto)_ now passes every frame against projectM 4.1.3 on the Apple M4 Pro, instead of 74, and its feedback image matches byte for byte at every frame instead of at frames 1 to 48. At frame 49 three pixels of its classic waveform line were one level of red darker than projectM's. The preset fades the wave's alpha with the volume. projectM sums the volume and computes the fade as floats, rounding after each step; Widmo did both in float64 and rounded once, which left the alpha four float32 steps away. Widmo now follows projectM's float steps for the volume, the alpha and the wave's colour. Replaying all 541 importable originals gained one checkpoint and lost none: _Liquid Beats_ now matches at all five. Mean RGB error over the corpus fell from 0.20146 to 0.19125, and no checkpoint's error rose. The ledger now records **524 matches, 17 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frame diverged

After the [line-tie correction](../slowfast-line-ties/RESULTS.md), _Liquid Beats_ failed only at frame 90, where 66% of pixels changed. Over 120 consecutive frames the original differed from frame 6 on, at one to thirty pixels a frame and by one level each, and failed from frame 66. [Frame-49 trace](trace.json)

A copy whose composite shader shows the feedback image's texels separated two things. The feedback image matched projectM byte for byte at frames 1 to 48, so the early single-level differences arise in the composite shader. At frame 49 the feedback image itself differed, at three pixels on the waveform line.

| Pixel      | Widmo         | projectM      |
| ---------- | ------------- | ------------- |
| (140, 111) | 215, 143, 180 | 216, 143, 180 |
| (298, 289) | 215, 144, 182 | 216, 144, 182 |
| (210, 377) | 215, 144, 182 | 216, 144, 182 |

The warp shader bends its sample coordinate by the tangent of a blurred copy of the image, so the difference grew: 7 pixels at frame 50, 91 at frame 55, 2,139 at frame 60 and 82,962 at frame 70.

## projectM's arithmetic

The preset sets `bModWaveAlphaByVolume=1` with a fade range of 0.97 to 1.67 and `fWaveAlpha=1.2`. projectM holds the volume as a float: it adds the bass, middle and treble levels as floats and multiplies by `0.333f`. The fade is then `alpha * ((vol - start) / (end - start))`, each operation rounded to float.

| At frame 49 |       Widmo before |           projectM |
| ----------- | -----------------: | -----------------: |
| Volume      | 1.4544419896602632 | 1.4544421434402466 |
| Wave alpha  | 0.8304720520973206 | 0.8304722905158997 |

The two alphas are four float32 steps apart. The line blends over the image as `alpha·colour + (1 − alpha)·image`, and a difference that small moves the result by a level only where the blend lands on a rounding boundary. The volume lies inside the fade range with an alpha below 1 at 41 of the 120 frames, and the alpha differed at 39 of them; frame 49 was the first at which a pixel landed on a boundary.

projectM computes the rest of the wave's alpha and colour the same way. Modes 2 and 5 multiply the alpha by a float constant for the image size. Mode 3 multiplies by its constant, by `1.3f` and by the squared treble, one at a time. The volume fade starts again from the preset's alpha and so drops those scales. The colour is cast to floats before each channel is divided by the largest.

## Production change

The analysis now sums the three band levels in float32 and scales the sum by the float32 nearest 0.333. The classic wave computes its alpha in projectM's float steps for the mode scales and the volume fade, and rounds the colour to float32 before dividing it by its largest channel. [Audio analysis](../../../packages/audio/src/index.ts) · [Classic wave](../../../packages/widmo/src/classic-wave.ts)

A unit test requires the volume to equal the float32 chain at 60 frames of the test signal, and requires that the float64 sum gives another value at some of them. Another requires projectM's float32 alpha for a fade, for the mode-5 scale and for the mode-3 chain, at inputs where one rounding of the float64 result gives the neighbouring float32. It checks that the fade replaces the mode's scale, that the alpha is 0 below the range and the preset's alpha above it, and that the colour is rounded before it is divided. Each of eleven targeted mutations fails them, such as the volume summed in float64 or scaled by the decimal, the fade in one rounding, the fade keeping the mode's scale and the colour divided before rounding. A twelfth, scaling the colour by a reciprocal, gives the same float32 for every input tried and was dropped as equivalent.

## Regression fixture

A blended pixel shows the difference only on a rounding boundary, which is rare: with the line drawn over a ramp of every level, the arithmetic before the change moved two pixels in 120 frames, at frame 49. The [fixture](../../fixtures/wave-alpha-float32.milk) therefore draws a thick circle waveform with the preset's fade over a colour ramp that is redrawn each frame, and freezes the image after frame 49 with the wave off. Before the change, frames 49 to 120 differed from projectM at pixels (281, 152) and (281, 154), by one level of red. That is far inside the usual tolerances, so the comparison requires every RGB byte to equal projectM's. With the change, all 120 frames match exactly. [Fixture measurements](fixture-metrics.json)

![Liquid Beats pixels differing from projectM at frame 90: before and after the change](liquid-beats-differences.png)

_Frame 90 of_ Liquid Beats*, the checkpoint that failed. Orange marks a pixel whose RGB bytes differ from projectM's, over a dimmed copy of projectM's frame. Top: before the change, 254,240 pixels. Bottom: after it, 10.*

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The volume and the wave's alpha and colour are computed for every preset, so all 541 originals that import were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references, in five batches chained through each other's ledgers. The other eleven still fail to import. Measurements changed for two originals, both among the 190 that fade the wave with the volume. [Replayed originals](affected.json)

| Measure                                                    |  Before |   After |
| ---------------------------------------------------------- | ------: | ------: |
| Originals matching at all five checkpoints                 |     523 |     524 |
| Passing checkpoints gained or lost                         |       — |  +1, −0 |
| Byte-identical checkpoints of all 541 importable originals |     525 |     525 |
| Mean RGB error over all 2,705 checkpoints                  | 0.20146 | 0.19125 |

_Liquid Beats_ gained frame 90, where its error fell from 27.48 to 0.00002 and the share of changed pixels from 66% to none, and its error at frame 60 fell from 0.009 to 0.00005. _Stahlregen & Geiss + TobiasWolfBoi - Space Gelatin (Color Xplosion)_, which already matched, fell at frames 30, 60 and 90, from as much as 0.059 to 0.00001. Of the 2,705 checkpoints, mean RGB error fell at these five and was unchanged at the other 2,700. It rose at none.

## Next difference

_Liquid Beats_ now matches projectM at all five checkpoints and passes all 120 consecutive frames. Its feedback image matches byte for byte at every frame. The original still differs at 1,194 pixels over the 120 frames, each by one level, in its composite shader, which raises its colour to a power and takes a square root.

Seventeen originals still diverge. Three fail at a single checkpoint: _martin - girlie affairs_ at frame 60, _Unchained - Free to Feel (Valium Remix)_ at frame 90 and _Flexi - mindblob 2.0 [stahlregens glass texture garden mix]_ at frame 120. The [motion-vector correction](../girlie-motion-snap/RESULTS.md) traces _girlie affairs_.

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison wave-alpha-float32'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
WIDMO_CAPTURE_ONLY=1 WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/wave-alpha-float32.milk
```

To replay the originals, run the batch comparator over all of them against the previous ledger and close the batch out.

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --full --baseline verification/classic/slowfast-line-ties/corpus.json
python3 verification/native/closeout.py verification/classic/slowfast-line-ties/corpus.json "$BATCH"
```
