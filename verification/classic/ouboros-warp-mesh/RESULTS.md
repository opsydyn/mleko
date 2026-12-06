# Ouboros and the warp mesh coordinates

Frame 3 of *Stahlregen + Geiss + Martin - Ouboros (Metal Finish 2)* now matches projectM 4.1.3 byte for byte on the Apple M4 Pro. projectM raises the zoom exponent to a power and evaluates the warp sines in its warp vertex shader, in float32. It computes each vertex radius from float32 coordinates. Widmo did these calculations in float64 on the CPU, so some interpolated warp coordinates differed in their last bits. The *Ouboros* warp magnifies those differences into visible pixels. Replaying all 541 importable originals gained 1 checkpoint and lost none. *blarfff [Zebra puke mash-up by Stahlregen]* now matches at all five. Byte-identical checkpoints rose from 431 to 440. The ledger records **517 matches, 24 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frames diverged

After the [composite-grid correction](../ouboros-composite/RESULTS.md), frame 3 of a copy that shows the main image texel for texel differed at 5 pixels. The *Ouboros* warp compares brightness samples less than a fiftieth of a texel either side of each point. It multiplies their difference by 500, clamps it and uses it as a sampling offset of up to 1.4 texels, so tiny sampling differences move the sample.

Controls replaced the warp result at frame 3 only. Without the gradient term, frame 3 matched exactly. The gradient itself differed at 5 pixels and the brightness samples at 9. A control that wrote the fractional part of each coordinate times 2,560 differed at 723 pixels, so the coordinates themselves differed. [Frame-3 diagnostics](trace.json)

Four more controls wrote the low bits of the warp coordinate at every frame, using the original’s zoom and audio. With a zoom exponent of 1 and no warp, every pixel matched at frames 1, 2, 3, 4 and 30. The original’s zoom exponent of 0.42 alone left between 545 and 6,883 pixels differing in each of those frames. Its warp amount of 0.01 alone left 94 to 145 differing in each of the first three.

## projectM’s rule

projectM computes each vertex radius with `hypotf` after rounding the aspect-scaled coordinates to float32. Widmo used the exact products. At 640 × 400 the radius then differed at 86 of 825 vertices. With Widmo’s float64 `hypot` on the rounded products, all 825 radii agreed.

The warp vertex shader raises the zoom exponent to the power 2r − 1, where r is the vertex radius, in float32. A Metal compute kernel on the same GPU computed that power for every vertex. In the control without warp, feeding Widmo the kernel’s fast-math `pow` values reproduced projectM at all five sampled frames. The precise `pow` values left up to 2,781 pixels differing per frame. Plain `pow` in Widmo’s vertex shader gave the same results as the fast-math kernel.

projectM’s shader source adds the four warp terms one at a time. Its compiled shader instead behaves as if it adds each sine and cosine pair first and then applies the warp amount once:

| Warp terms in Widmo’s vertex shader | Differing pixels at frames 1, 2, 3, 4 and 30, warp only |
| --- | --- |
| Four additions in source order | 16,485, 19,418, 21,039, 22,688, 22,940 |
| CPU sines and cosines, each pair added in float32, one fused multiply-add | 94, 145, 145, 0, 0 |
| Shader sines and cosines, each pair added in float32, one fused multiply-add | 0 at all five |

[Radius, exponent and warp measurements](trace.json)

## Production change

Each mesh vertex now carries the zoom exponent and projectM’s float32 radius. Each frame carries the warp time, the inverse warp scale and the four warp factors. The warp vertex shader evaluates the power and the four sines and cosines. It adds each pair in float32 and applies the warp amount with one fused multiply-add. Each vertex now needs 12 floats instead of 13, and each frame six more. The CPU no longer evaluates 3,300 sines and cosines per frame. The mesh has 825 vertices at every resolution. Frame timing was not measured for this change. [Warp mesh shader](../../../packages/widmo/src/legacy-gpu.ts) · [Mesh values](../../../packages/widmo/src/legacy.ts)

## Regression fixture

The [fixture](../../fixtures/warp-mesh-precision.milk) writes the low bits of the warp coordinate while zoom, zoom exponent and warp amount change over time. Before the change, 4,243, 8,625, 6,049, 4,360 and 1,713 pixels differed from projectM at frames 1, 30, 60, 90 and 120. Mean RGB error stayed at or below 0.021, within the usual tolerances, so the comparison requires every RGB byte to equal projectM’s. With the change, all five checkpoints match exactly. Reverting any one part of the change makes the fixture fail. [Fixture measurements](fixture-metrics.json)

![Fixture pixels differing from projectM at frame 30: before and after the change](fixture-differences.png)

*Frame 30 of the fixture. Orange marks a pixel whose RGB bytes differ from projectM’s. Left: before the change, with differences clustered around individual mesh vertices. Right: after it.*

Further controls added one group of settings to the fixture each. The change made each of them match projectM exactly at all five checkpoints, except where per-pixel equations read `ang`:

| Settings added | Before, per checkpoint | After |
| --- | ---: | ---: |
| Rotation, centre and stretch | 2,366–9,755 | 0 |
| Warp scale and animation speed | 1,200–4,090 | 0 |
| Translation | 3,933–7,583 | 0 |
| Per-pixel equations reading x and y | 3,061–6,859 | 0 |
| Per-pixel equations reading `rad` | 3,889–6,316 | 0 |
| Per-pixel equations reading `ang` | 3,847–8,741 | 243–606 |

projectM supplies `ang` as `atan2f` of the float32 coordinates, and Widmo supplied a float64 angle. The [per-pixel radius and angle correction](../per-pixel-polar/RESULTS.md) confirmed that cause: the `ang` control now matches at all five checkpoints. [Configuration controls](trace.json)

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. All 541 importable originals were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 244 of them. No checkpoint changed from passing to failing. *blarfff* gained frame 120, where its mean RGB error fell from 3.54 to 0.03.

| Measure over 2,705 checkpoints | Before | After |
| --- | ---: | ---: |
| Byte-identical to projectM | 431 | 440 |
| Mean RGB error | 0.2986 | 0.2968 |

Mean RGB error fell at 628 checkpoints and was unchanged at 2,015. It rose at 62. Forty-six of those rises are in 32 originals that still match at all five checkpoints, none by more than 0.0051. The other 16 are in 11 diverging originals. The largest, 0.41, is at frame 90 of *Geiss - Liquid Beats (janky ripple warp reflecto)*, where the error was already 57.

## Next difference

Over 120 consecutive frames, *Ouboros* now passes 56 frames instead of 55 and still first fails at frame 30. Its output matches at frames 2 and 3. Frame 4 still differs at 34 pixels. In the copy that shows the main image, frame 3 still differs at 2 pixels. The warp coordinates now match exactly. At frame 3 the first gradient and the vertical component of the mirrored gradient also match. Its horizontal component differs at 4 pixels, including both remaining pixels. [Remaining frame-3 measurements](trace.json) The [mirrored-offset correction](../ouboros-mirrored-offset/RESULTS.md) traced it to the mirrored coordinate and made frame 3 match.

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison warp-mesh-precision'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
WIDMO_CAPTURE_ONLY=1 WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/warp-mesh-precision.milk
```

To replay every importable original, run the batch comparator with `--full`. Then close out the batch against the previous ledger.

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/ouboros-composite/corpus.json --full
python3 verification/native/closeout.py verification/classic/ouboros-composite/corpus.json "$BATCH"
```
