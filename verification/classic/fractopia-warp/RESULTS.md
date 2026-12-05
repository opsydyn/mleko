# Fractopia Kaleidoscope frame-3 warp

The three frame-3 pixels now match projectM 4.1.3 on the Apple M4 Pro. With projectM’s incoming history and both blur textures fixed, Widmo reproduced every RGBA8 byte of the 640 × 400 warp. Both components of the interpolated UV and both sampled main-texture channels matched as float32 values at all 256,000 fragments. [Inputs, measurements and hashes](trace.json)

| Display pixel | Channel | Previous main texture sample | projectM and corrected sample | Output byte before → after |
| --- | --- | ---: | ---: | ---: |
| (468, 134) | Blue | 0.233578429 | 0.231617644 | 67 → 66 |
| (116, 177) | Green | 0.476470590 | 0.474754900 | 135 → 134 |
| (597, 254) | Green | 0.371813715 | 0.373774499 | 105 → 106 |

## Where the addresses diverged

The clip coordinates, initial UV, stretched UV, centered coordinates and per-pixel translations agreed before rotation. At the frame-3 angle, Widmo supplied a sine of 0.21458150446414948 from the CPU. The native vertex shader evaluated the same float32 angle to 0.21458148956298828. Evaluating sine and cosine in the WebGPU vertex shader reproduced both native values. All three pixel differences persisted until the rotation and translation used the same rounding points. [Rotation probes and controls](trace.json)

We used the linked projectM warp program to draw its 825 vertices as points, then read the vertex outputs from a float attachment. Feeding those values into WebGPU reproduced every interpolated UV. An earlier control used native transform feedback from a separate draw and left one pixel different. The linked draw isolated the remaining error to the values supplied for interpolation.

For each vertex the native result rounds translation plus one half before subtracting it from the rotation center. It accumulates the cosine contribution first, then the signed sine contribution, using fused multiply-adds. A final fused multiply-add applies inverse aspect and the half-texel bias. Explicitly rounding the center subtraction one operation later left 72,877 horizontal and 125,824 vertical UV differences. The corrected order reproduced the linked vertex values on both axes at all 825 vertices. The vertex buffer now carries the rotation angle in radians and uses one fewer float per vertex. [Production warp shader](../../../packages/widmo/src/legacy-gpu.ts)

## Ordinary playback and regression

Using Widmo’s own feedback, the warp was byte-identical to projectM on frames 1, 2 and 3. Frame 4 had identical incoming history and 20 differing warp pixels. At the five standard final-image checkpoints, *Fractopia Kaleidoscope* had zero pixels outside tolerance after the change. Previously that share was 0.378% at frame 60 and 0.145% at frame 120. [Per-frame warp evidence](trace.json)

Fresh projectM renders of *Fractopia*, *the distant point between* and *dedicated to the sherwin maxawow* reproduced the cached reference RGB at all 15 checkpoints. [Native checkpoint hashes](native-checkpoints.json)

The standalone regression varies the rotation angle over time, translates each vertex by a different amount and uses UVs to draw fine bands. The previous renderer failed all five checkpoints with 8.41%–11.54% of pixels outside tolerance. The corrected renderer passed all five with 0.60%–1.10% outside tolerance. [Preset](../../fixtures/warp-rotation-translation.milk) · [Before and after measurements](fixture-metrics.json)

## Full corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. All 541 renderable originals emitted different GPU shader code and ran at frames 1, 30, 60, 90 and 120. The browser used cached native images for 524 originals and freshly captured references for 17. The 2,705 comparisons gained 5 passing checkpoints and lost 0. The ledger now records **511 matches, 30 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

| Original | Checkpoints gained | Checkpoints lost | Current result |
| --- | --- | --- | --- |
| Flexi - the distant point between | 120 | — | All five pass |
| Flexi, martin + geiss - dedicated to the sherwin maxawow | 90 | — | All five pass |
| Geiss - Cosmic Dust 2 - Tiny Reaction Diffusion Mix | 90 | — | Diverged |
| Geiss - Explosion 2 | 60 | — | Diverged |
| Stahlregen & Flexi + Geiss - Tiger No.5 (Random texture flow) | 60 | — | Diverged |

The checkout passed strict type checking, lint, formatting, dead-code analysis, the production build, 552 unit tests and 152 browser tests. The saved diagnostic also passed strict type checking and reproduced both native output hashes.

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison warp-rotation-translation'
```

To repeat the held-input comparison, start the playground preview. Supply the original *Fractopia Kaleidoscope* file and the preview URL to the verifier. It validates the original and three retained textures by SHA-256, evaluates the first three frames of the preset and draws the third warp using the captured native inputs. It checks the full RGBA8 output and a second float attachment containing UV, green sample and blue sample for every fragment. [Verifier](verify.ts)

```sh
bun run preview --host 127.0.0.1
```

```sh
bun verification/classic/fractopia-warp/verify.ts "$ORIGINAL" "$PREVIEW"
```

To regenerate the native observations on macOS, enable the readback patch in the pinned reference build. Set `REFERENCE` to the executable printed by the build and `CAPTURE` to a new directory. The probe exits after writing frame 3. Its three input hashes, RGBA8 warp hash and interleaved float hash reproduced the retained measurements in a fresh build. The reference emitted its startup OpenGL 0x500 diagnostic before readback. [Native capture patch](capture.patch) · [Expected hashes](trace.json)

```sh
WIDMO_FRACTOPIA_PROBE=1 bash verification/native/build.sh "$REFERENCE_OUTPUT"
mkdir -p "$CAPTURE"
WIDMO_FRACTOPIA_CAPTURE="$CAPTURE" WIDMO_TRACE="$CAPTURE/signals.f32" \
  WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" "$REFERENCE" "$ORIGINAL" "$CAPTURE"
shasum -a 256 "$CAPTURE"/*.rgba "$CAPTURE/uv-and-samples.f32"
```
