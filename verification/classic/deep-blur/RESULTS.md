# MilkDrop blur levels 2 and 3

*predator-prey-spirals* and *smashing fractals* gained full five-checkpoint matches against projectM 4.1.3. *Fractopia Kaleidoscope* kept all five. The updated ledger has **509 matches, 32 visual divergences and 11 original-byte import failures** across 552 originals. All measurements below used the Apple M4 Pro, hardware Chrome WebGPU, the native OpenGL reference, a 640 × 400 canvas and the standard synthetic audio. [Corpus ledger](corpus.json) · [Checkpoint changes](checkpoint-summary.json)

## First differing blur pass

We captured the native attachment after each horizontal and vertical draw. For each WebGPU pass at levels 2 and 3, we supplied the output of the immediately preceding **native** pass and compared all four output channels across all 120 frames. Each measurement therefore isolates one draw from earlier rounding errors and from recursive feedback. The table counts pixels that differed across those 120 images. Each affected channel differed by one byte value. [Raw measurements, capture hashes and first differing texels](trace.json)

| Original | First level-2 horizontal difference, Mleko → projectM | Level-2 horizontal pixels | Level-3 horizontal pixels | Vertical pixels at either level |
| --- | --- | ---: | ---: | ---: |
| predator-prey-spirals | Frame 1, (51, 19), red 10 → 11 | 109 | 198 | 0 |
| smashing fractals | Frame 3, (25, 21), blue 23 → 22 | 111 | 28 | 0 |
| Fractopia Kaleidoscope | Frame 1 | 129 | 3 | 0 |

The horizontal pass now accumulates its four weighted sample pairs with an explicit WGSL fused multiply-add in projectM source order at every blur level. With the native inputs held fixed, this cleared all 578 differing pixel observations. **All 1,440 output images matched byte for byte** across three presets, four draws and 120 frames. The vertical passes already matched with identical inputs. The retained striped preset exposes the change without an external preset pack. Before the fix, 41.42% of its pixels exceeded the RGB tolerance at each checkpoint. The corrected first frame matched every native RGB byte. [Striped regression preset](../../fixtures/deep-blur-stripes.milk) · [Native reference image](fixture/1.png)

## Fractopia’s feedback

Correcting both blur levels alone made 7.069% of the frame-120 pixels in *Fractopia Kaleidoscope* exceed tolerance. Its first two feedback histories matched projectM byte for byte. On frame 3, four pixels in the warp differed with identical input history and blur. Probing texture coordinates and shader terms traced a difference to the incoming warp UV. In the 33 × 25 mesh, 432 horizontal and 345 vertical translations differed from the native values. [Warp pixels and shader probes](fractopia.json)

projectM’s `PerPixelMesh.cpp` rounds the completed viewport coordinate to float32 before widening it into the double-precision per-pixel equation register. Applying the same rule to X and Y matched native translations at all 825 vertices. A control that also rounded the intermediate product left 132 differing translations on each axis. An independent preset that directly scales X and Y reproduced all 825 native translations in both a 640 × 400 landscape viewport and a 401 × 641 portrait viewport. The regression retains samples from both. Ordinary frame 3 still has three one-byte warp-pixel differences. Their cause remains open. [Native-coordinate regression](../../../packages/mleko/src/legacy.test.ts)

## Ordinary playback

Each playback run used its own rendered frames as feedback. The values are percentages of output pixels outside the standard tolerance. The checkpoint limit is 3%. The native captures made during this trace reproduced the cached RGB references at all 15 checkpoints. [All five checkpoints, including isolated level-2 and level-3 changes](trace.json)

| Original and frame | Previous renderer | Both blur levels corrected | Both blur levels and coordinate rounding |
| --- | ---: | ---: | ---: |
| predator-prey-spirals, 120 | 4.471% | 0.352% | 0.296% |
| smashing fractals, 90 | 3.295% | 0.081% | 0.081% |
| Fractopia Kaleidoscope, 120 | 0.404% | 7.069% | 0.145% |

A fresh source scan verified all 552 original SHA-256 values. Of the 541 renderable originals, 123 emitted different blur shader code and 229 referred to X or Y in their per-pixel equations. The groups overlap by 43. We replayed all **309** affected originals at frames 1, 30, 60, 90 and 120. Across **1,545 comparisons**, two checkpoints gained passes and zero lost a pass. Of the 309, 294 matched at all five checkpoints and 15 still diverged. The ledger carries forward the measurements for the other 232 renderable originals. [Affected files and selection reason](affected.json) · [Checkpoint summary](checkpoint-summary.json)

The integrated checkout passed 552 unit tests, 151 browser tests, strict type checking, lint, formatting, dead-code analysis and the production build. A separate rerun of the three originals on that build reproduced all 15 checkpoint measurements.

## Reproduce

The standalone regression loads the striped preset through the playground’s upload flow. It uses the retained native images and requires a hardware WebGPU adapter.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison deep-blur-stripes'
```

To repeat the controlled pass trace, build the pinned native reference on macOS with blur attachment readback enabled. The build prints the path to the reference executable. Start the built playground preview in a separate terminal. For each original, use a fresh capture directory and supply that original’s path, the printed executable path and the preview URL.

```sh
MLEKO_BLUR_PROBE=1 bash verification/native/build.sh "$REFERENCE_OUTPUT"
bun run preview --host 127.0.0.1
```

```sh
mkdir -p "$CAPTURE"
MLEKO_BLUR_CAPTURE="$CAPTURE" MLEKO_TRACE="$CAPTURE/signals.f32" \
  MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" "$REFERENCE" "$ORIGINAL" "$CAPTURE"
bun verification/classic/deep-blur/verify.ts "$ORIGINAL" "$CAPTURE" "$PREVIEW"
```

Building the pinned reference from a fresh archive extraction reproduced all three native attachment digests and all 15 full-frame RGB images. The macOS OpenGL reference reported its existing GL 0x500 diagnostic before frame readback. Each image readback completed.

The verifier checks the original file and native attachment SHA-256 digests. It runs the production shader for each pass on hardware WebGPU and compares every RGBA byte. Native capture filenames use zero-based frame numbers. The trace and verifier report one-based playback frames. [Native readback patch](capture.patch) · [WebGPU verifier](verify.ts)
