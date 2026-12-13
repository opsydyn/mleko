# Shape 0 in girlie affairs

Shape 0’s outline contributes to the frame-60 divergence. On an Apple M4 Pro at 640 × 400, the original produced 51,280 displayed outliers. Changing four outline pixels on frame 30 alone reduced that count by 4,585. In a separate experiment, disabling the outline in both engines produced 387 outliers at frame 60 and a pass at all five checkpoints. The original still fails frame 60.

## Frame-30 draw

We captured projectM 4.1.3’s warp output, post-motion texture, triangle-fan fill and completed shape. The WebGPU probe supplied the native warp as the draw background and the native post-motion texture as the shape’s texture input. Each upload was read back before the draw and verified byte-for-byte. Under those conditions the fill matched all 1,024,000 native RGBA bytes. The outline introduced four pixels exceeding 16 levels in an RGB channel, with a peak difference of 93. Replacing the completed fill with native bytes before the outline reproduced exactly the same errors. Ordinary playback already had 21 background outliers before this draw.

| Pixel (x, y from top left) | Mleko RGBA after outline | projectM RGBA after outline |
| --- | --- | --- |
| (344, 178) | 121, 94, 89, 193 | 71, 55, 53, 255 |
| (349, 183) | 0, 0, 0, 255 | 79, 62, 58, 193 |
| (335, 187) | 127, 99, 94, 194 | 34, 26, 26, 255 |
| (340, 191) | 134, 105, 99, 136 | 95, 75, 70, 159 |

## Accumulated playback

All runs started from reset with the standard synthetic audio and manual clock. For the four-pixel intervention, we copied only those four native RGBA values into Mleko immediately after the ordinary frame-30 outline. We verified the entire modified attachment against the ordinary draw with precisely those four substitutions. Both engines played the original preset throughout this control. The other three variants change the indicated shape setting in both renderers from frame 1.

| Replay | Frame-60 RGB outliers | Frame-60 mean absolute RGB error | Passing checkpoints |
| --- | ---: | ---: | ---: |
| Ordinary original | 51,280 | 4.76438 | 4/5 |
| Four corrected pixels on frame 30 | 46,695 | 4.35862 | 4/5 |
| Fill transparent in both engines | 32,900 | 3.64615 | 4/5 |
| Outline transparent in both engines | 387 | 0.20165 | 5/5 |
| Shape disabled in both engines | 389 | 0.20667 | 5/5 |

The variant scores use each variant’s own native reference. They establish how playback behaves without that drawing operation. The four-pixel experiment measures a localized intervention in the original image. Its reduction is a net count because feedback can move outliers between pixels. Supplying both full native inputs to frame 30 also changes the prior accumulated history, so its later display scores do not isolate the outline. [Draw comparisons and all checkpoint scores](measurements.json)

The production ledger remains at **431 matched, 54 visually divergent and 67 import failures**. The next control should capture the native six-sided outline’s vertex buffer and draw its edges individually over the native fill. Compare fragment coverage and blend output at the four coordinates, including shared corners in original draw order. This distinguishes endpoint placement, rasterization and overlapping edge blends before choosing a production change.

Seven hardware controls repeated with identical scores and attachment measurements. The uninstrumented production replay reproduced all five existing scores exactly, including the frame-60 failure. The production build, type check, lint, formatting, dead-code analysis and all 428 unit tests passed.

## Reproduction

Use the pinned original collection, native reference and synthetic fixture from the [collection instructions](../RESULTS.md#reproduce-the-collection-run-on-macos). Apply the [single-frame attachment patch](../one-checkpoint/native.patch), the [native sampler trace](../shape-sampler/native-sampler.patch) and [fill capture patch](native.patch) to the diagnostic native checkout, and rebuild. The capture script checks the source hash and compares the five ordinary instrumented native PPMs byte-for-byte with their previous references.

In a disposable Mleko checkout at aac61ab, set the absolute paths to the subject manifest, native reference executable and a fresh scratch directory. The probe’s diagnostic readbacks and substitutions run only on frame 30.

```sh
study=verification/classic/girlie-shape
mkdir -p "$scratch"
MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" python3 "$study/capture.py" "$manifest" "$reference" "$scratch"
git apply "$study/browser.patch"
cp "$study/control.spec.js.in" apps/playground/browser/girlie-shape.spec.js
bun run build
GIRLIE_SHAPE="$scratch" SHAPE_EXPECTED="$PWD/$study/measurements.json" bunx playwright test -c apps/playground/playwright.config.ts girlie-shape
python3 "$study/metrics.py" "$scratch" > "$scratch/replay.json"
cmp "$scratch/replay.json" "$study/measurements.json"
```
