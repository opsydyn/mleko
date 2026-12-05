# Ouboros and the composite grid

Frame 2 of *Stahlregen + Geiss + Martin - Ouboros (Metal Finish 2)* now matches projectM 4.1.3 byte for byte on the Apple M4 Pro. projectM draws every composite shader over a 32 by 24 grid of vertices that the CPU computes in float32. The rasterizer interpolates texture coordinates from those vertices in GL's bottom-up row order. Widmo drew most composites as one full-screen triangle in top-down order, so some interpolated coordinates differed in their last bit. Bilinear filtering quantizes its weights, and in some columns and rows that last bit changed a sampled value. Replaying all 541 importable originals gained and lost no checkpoints. Byte-identical checkpoints rose from 359 to 431, and mean RGB error fell at 881 of 2,705 checkpoints. The ledger still records **516 matches, 25 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frames diverged

After the [dot-cell correction](../ouboros-dots/RESULTS.md), the main image of *Ouboros* matched at frame 2, but the output still differed at 23 pixels. Each was one or two levels of green, and 17 lay in columns 287 and 352. The composite takes the difference between the samples one texel to either side, and between those one texel above and below. It subtracts twice that gradient from a coordinate and divides a brightness constant by the coordinate’s length, so small sampling differences become visible.

Four native controls replaced the composite. Copying the original composite unchanged reproduced projectM’s original output exactly. Removing the gradient term still left 25 differing pixels, so the gradient was not the only route. Two controls wrote the fractional part of 1,020 times each sample’s red value. With bilinear weights of exactly one half, those fractions are zero. Widmo’s were zero everywhere. At lit pixels in columns 287 and 352, projectM’s were 0.25 or 0.75, for the centre sample as well as its neighbours. Its interpolated coordinates in those columns lay just off the texel corner. [Controls and counts](trace.json)

## projectM’s rule

`FinalComposite::InitializeMesh` places the grid points with `SquishToCenter`, which calls `powf`, and derives each clip-space position from the rounded texture coordinate. It adds the half texel, computed as `0.5f / width`, to the texture coordinate at each vertex. The composite vertex shader passes both through unchanged. Two Widmo controls located the remaining differences:

| Composite drawing in Widmo | Frame-2 pixels differing in *Ouboros* | Fixture pixels differing per checkpoint |
| --- | ---: | ---: |
| One full-screen triangle, half texel added per fragment | 23 | 42,219 |
| projectM’s float32 grid and half texel | 0 | 650, in rows 182 and 240 |
| projectM’s grid, drawn in bottom-up row order and flipped | 0 | 0 |

## Production change

Every composite shader now draws projectM’s grid, using its float32 vertices. The CPU writes the float32 half texel each frame, and the vertex shader adds it to each texture coordinate. The composite draws in native row order to a full-resolution RGBA8 target. A final pass copies it to the screen with its rows reversed. This costs four bytes per framebuffer pixel and one full-screen pass per frame. Hue colours and polar coordinates still come from Widmo’s own grid formula. [Composite grid](../../../packages/widmo/src/hue-shader.ts) · [Composite stages](../../../packages/widmo/src/legacy-gpu.ts)

## Regression fixture

The [fixture](../../fixtures/composite-mesh-uv.milk) samples the low-quality noise texture at each pixel and one texel to its left. It writes the fractional part of 2,040 times each sampled value, which exposes any change in a filter weight. Before the change, 42,219 pixels differed from projectM at every checkpoint, in bands of columns and rows. With the change, all five checkpoints match exactly. The grid alone still differed at 650 pixels but passed the usual tolerances, so the comparison requires every RGB byte to equal projectM’s. [Fixture measurements](fixture-metrics.json)

![Fixture pixels differing from projectM: before, with projectM’s grid only, and with the full change](fixture-differences.png)

*Frame 1 of the fixture. Orange marks a pixel whose RGB bytes differ from projectM’s. Left to right: before the change, with projectM’s grid only, and with the full change.*

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The change reaches every original with a composite shader, so all 541 importable originals were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. 238 of them draw a composite shader, and 231 of those changed measurements. None of the other 303 changed. No checkpoint changed between passing and failing.

| Measure over 2,705 checkpoints | Before | After |
| --- | ---: | ---: |
| Byte-identical to projectM | 359 | 431 |
| Mean RGB error | 0.302 | 0.299 |

Mean RGB error fell at 881 checkpoints and was unchanged at 1,775. It rose at 49, none by more than 0.00026.

At 1920 × 1080, *Ouboros* kept a median frame interval of 16.7 ms with no missed refreshes, before and after the change, in two runs each. The extra pass fits within the display refresh on this machine. [Timing runs](performance.json)

## Next difference

Over 120 consecutive frames, *Ouboros* still passes 55 frames and first fails at frame 30. Its output at frame 3 now differs at one pixel instead of 16, and at frame 4 at 34 instead of 47. The main image at frame 3 differs at 20 pixels by one to three levels, which is the first frame in which the warp carries the drawn dots forward. The warp, not the composite, now sets the first difference.

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison composite-mesh-uv'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
WIDMO_CAPTURE_ONLY=1 WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/composite-mesh-uv.milk
```

To replay every importable original, run the batch comparator with `--full`. Then close out the batch against the previous ledger.

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/ouboros-dots/corpus.json --full
python3 verification/native/closeout.py verification/classic/ouboros-dots/corpus.json "$BATCH"
```
