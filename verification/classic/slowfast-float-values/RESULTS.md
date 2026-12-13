# Slowfast and float32 preset values

Over 120 consecutive frames, *fed - slowfast 1.1* now passes every frame against projectM 4.1.3 on the Apple M4 Pro, instead of 106, and matches byte for byte at frames 1 to 49 instead of 1 to 3. At frame 4 its warped texture coordinate differed from projectM's by one float32 step across bands of the image. projectM holds every numeric preset field as a float and widens it into the EEL register before the equations run. Mleko held the decimal value as a double, so the preset's `zoom+0.15` rounded to a different float32 zoom on every second frame. Mleko now rounds each parsed field, and each default, to float32. Replaying all 541 importable originals gained one checkpoint and lost none: *fed - slowfast 1.1* now matches at all five. Byte-identical checkpoints rose from 493 to 508 and mean RGB error over the corpus fell from 0.22805 to 0.22781. The ledger now records **523 matches, 18 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frame diverged

*fed - slowfast 1.1* was the diverging original nearest to matching: it failed only at frame 120, where 5.8% of pixels changed. Over 120 consecutive frames it first differed at frame 4, at 8 pixels in columns 359 to 363 of rows 314 and 315. A copy whose composite shader shows the feedback image's texels differed at two pixels of that frame, each by a few levels. [Frame-4 trace](trace.json)

The warp shader samples the image at `uv` and then at a coordinate scaled by the first sample's brightness:

```hlsl
ret=GetPixel(uv);
float2 mo=uv-uv_orig;
ret=GetPixel(uv_orig+mo*lum(ret));
```

Copies whose warp shader wrote the low bits of one intermediate from frame 4 on located the difference in `uv` itself, before any sample.

| Intermediate at frame 4 | Differing pixels, of 256,000 |
| --- | ---: |
| `uv_orig.x` | 0 |
| `uv.x` | 59,179 |
| `uv.y` | 86,901 |
| First sample, each channel | 32 to 36 |
| Second sample | 2 |

A copy that wrote the low bits of `uv` on every frame differed at frames 2, 4, 6, 8, 10, 20, 30 and 60 and matched at frames 1, 3, 5, 7, 9, 90 and 120. The differences in x formed column bands and those in y formed row bands, each by one float32 step, which is what a zoom one float32 step away produces.

## projectM's values

The preset sets `zoom=1.33450`. While the bass and treble are high, its per-frame code sets the zoom to `zoom+0.15-0.3*(normalframez%2)`, alternating each frame. projectM's preset state holds `zoom` as a float, 1.3344999551773071, and widens that into the EEL register.

| Frames | projectM's sum | As float32 | Mleko's sum before | As float32 |
| --- | ---: | ---: | ---: | ---: |
| Even | 1.484499955177307 | 1.4844999313354492 | 1.4845 | 1.4845000505447388 |
| Odd | 1.184499955177307 | 1.184499979019165 | 1.1845 | 1.184499979019165 |

On even frames the two sums round to neighbouring float32 values, and the mesh zoom differs by one step. On odd frames they round to the same value. The preset's own zoom, unchanged by equations, rounds to the same float32 either way, which is why a preset must compute with a field for the difference to show.

projectM reads every numeric field with `std::stof` into a float: the warp and wave parameters, the decay, the borders, the motion vectors, the blur limits and the fields of custom shapes and waves. Its defaults are float literals. `LoadStateVariables` casts each to a double before the per-frame equations run.

## Production change

The preset parser now rounds each numeric field to float32 as it reads it. The five defaults that are not exact in binary are rounded too: 0.98 for the decay, 0.8 for the wave alpha, 0.9 for the motion-vector length, 0.01 for both border sizes and 0.1 for a shape's radius. [Preset parser](../../../packages/mleko/src/legacy-preset.ts) · [Frame registers](../../../packages/mleko/src/legacy.ts) · [Shape defaults](../../../packages/mleko/src/legacy-geometry.ts)

A unit test requires the mesh zoom of a preset with `zoom=1.3345` and `zoom=zoom+0.15` to be projectM's float32 and not the one the decimal gives. It reads five explicit fields and five defaults back through equations that magnify the gap between a decimal and its float32, checks a shape field and a wave field at the parser, and checks a shape's default radius through an equation that turns the gap into a side count. Each of seven targeted mutations fails it: the parsed value or any one of the six defaults kept as a double.

The default end of the wave-alpha volume range, 0.95, stays a double. It is used in one division whose result no test here could tell apart, so it was left alone.

## Regression fixture

The [fixture](../../fixtures/preset-float-values.milk) sets `zoom=1.3345` and `fDecay=0.98`. Its per-frame code adds 0.15 to the zoom and sets `q1` to `(decay-0.98)*10000000`, which is 0.19 for the float32 decay and 0 for the decimal. Its warp shader writes the low bits of `uv.x` and `uv.y` to red and green and `q1` to blue. Before the change, 59,200 pixels differed from projectM in red, 77,440 in green and all 256,000 in blue at each of the five checkpoints. With the change, all 120 consecutive frames match exactly, and the comparison requires every RGB byte to equal projectM's. [Fixture measurements](fixture-metrics.json)

![Slowfast pixels differing from projectM at frame 120: before and after the change](slowfast-differences.png)

*Frame 120 of* fed - slowfast 1.1*, the checkpoint that failed. Orange marks a pixel whose RGB bytes differ from projectM's, over a dimmed copy of projectM's frame. Top: before the change, 110,481 pixels. Bottom: after it, 25,341.*

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Every preset's fields are affected, so all 541 originals that import were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references, in five batches chained through each other's ledgers. The other eleven still fail to import. Measurements changed for 171 originals. [Replayed originals](affected.json)

| Measure | Before | After |
| --- | ---: | ---: |
| Originals matching at all five checkpoints | 522 | 523 |
| Passing checkpoints gained or lost | — | +1, −0 |
| Byte-identical checkpoints of all 541 importable originals | 493 | 508 |
| Mean RGB error over all 2,705 checkpoints | 0.22805 | 0.22781 |

*fed - slowfast 1.1* gained frame 120, where its error fell from 1.85 to 0.18 and the share of changed pixels from 5.8% to 0.6%, and it became byte-identical at frame 30. Fifteen checkpoints became byte-identical, including four of *Goody - The Shakes* and two each of *Shreyas - Carnival* and *Geiss - Reaction Diffusion 2*. None lost byte identity. Other large falls are at frame 120 of *Geiss - Explosion 3*, which still diverges, from 3.31 to 2.56, and of *Geiss - Cosmic Dust 2 - Tiny Reaction Diffusion Mix*, from 0.64 to 0.009.

Of the 2,705 checkpoints, mean RGB error fell at 423 and was unchanged at 2,184. It rose at 98. Ninety-five of those rises are in 51 originals that still match at all five checkpoints, none by more than 0.009. The other three are in *Geiss - Liquid Beats (janky ripple warp reflecto)*, which already diverged: 3.06 at frame 90, where the error was 55.26, 2.01 at frame 60 and 0.11 at frame 30.

## Next difference

Over 120 consecutive frames, *fed - slowfast 1.1* now passes all 120 and matches byte for byte at frames 1 to 49. It first differs at frame 50, at 6 pixels in columns 303 and 304 of rows 143 to 145, where the classic waveform line crosses: Mleko and projectM light different pixels of the same short segment. The feedback then carries the difference on, to 25,341 pixels by frame 120. The [line-tie correction](../slowfast-line-ties/RESULTS.md) traces it. [Slowfast over 120 frames](trace.json)

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison preset-float-values'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/preset-float-values.milk
```

To replay the originals, run the batch comparator over all of them against the previous ledger and close the batch out.

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --full --baseline verification/classic/ouboros-viewport-product/corpus.json
python3 verification/native/closeout.py verification/classic/ouboros-viewport-product/corpus.json "$BATCH"
```
