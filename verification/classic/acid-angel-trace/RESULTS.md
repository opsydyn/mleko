# Acid Angel at the composite boundary

On Apple M4 Pro, the two engines supply substantially different main textures to the original Acid Angel composite on frame 30. Mleko has 54,482 active foreground pixels against 104,571 in projectM. Its foreground precision is 1.000 and recall is 0.572 under the existing neighbourhood tolerance. The difference is already present upstream of this frame's composite. The trace does not establish which earlier stage introduced it or how the composite would behave with identical main and blur inputs.

| Measurement at 640 × 400 | Main texture before composite | Final image |
| --- | ---: | ---: |
| Mean absolute RGB error, 0–255 | 19.192 | 11.929 |
| Pixels with any channel differing by over 16 | 41.19% | 17.07% |
| Mleko / native active foreground pixels | 54,482 / 104,571 | 1,413 / 26,627 |

[Mleko input](mleko-main-30.png) · [Native input](native-main-30.png) · [Mleko output](../sampler-coordinates/acid-angel-mleko-30.png) · [Native output](../sampler-coordinates/acid-angel-native-30.png) · [Measurements](metrics.json)

## Capture and controls

Both runs used the original preset with SHA-256 `81654bb9a443cdb571201a87ebe1c2970bf49591a54593757cd4fb3eed871255`, fixed 60 Hz stepping and the standard synthetic audio. The native probe reads the already flipped OpenGL main texture immediately before projectM 4.1.3 calls its final composite draw. The WebGPU probe inserts a texture-to-buffer copy in the same command encoder immediately before the screen render pass. Both engines continue through the authored composite. The saved input PNGs show RGB with opaque alpha. Final RGB bytes in both runs exactly matched the earlier uninstrumented Acid Angel captures.

The asymmetric [gradient fixture](../../fixtures/sampler-coordinates.milk) checks row order independently. Its raw input textures had mean RGB error 0.00098 with zero pixels over 16. Reversing the native rows raised mean error to 42.50 and put 93.5% of pixels over 16. The Acid Angel measurements use the same row order as the passing control.

## Reproduction

1. Use a disposable Mleko worktree at `e76c0cb` and the projectM crate specified by [the native build script](../../native/build.sh). Follow that script through its normal instrumentation step. Before CMake configuration, apply [native.patch](native.patch) with `patch -d "$src" -p1 < "$evidence/native.patch"`, where `$evidence` is the absolute path to this evidence directory. Finish the same build and link steps.
2. Run the native reference in a fresh process for each preset. Set `MLEKO_FRAME30_MAIN` to a writable output filename, `MLEKO_TRACE` to a separate signal filename and `MLEKO_TEXTURE_DIR` to the Mleko assets directory. Supply the preset path and an existing output directory as positional arguments. The probe writes tightly packed 640 × 400 RGBA8 in texture-coordinate row order. The standard harness writes the final image to `30.ppm`.
3. In the disposable worktree run `git apply "$evidence/browser.patch"` and `bun run build`. Set `MLEKO_STAGE_PRESET` to the absolute preset path and run `bunx playwright test -c apps/playground/playwright.config.ts acid-trace.spec --output "$output"`. Repeat with the gradient fixture and a separate output directory. The browser writes `main.png` and `final.png` inside each test's output directory.
4. Compare the RGB channels with the existing [pixel comparator](../../../apps/playground/browser/pixels.ts) in RGB foreground mode. Run the row-reversal control on the gradient and compare the final Acid Angel RGB bytes against the previously retained images. The patches are for isolated verification builds only.

The [feedback, warp and overlay trace](../acid-angel-stages/RESULTS.md) follows this discrepancy upstream at frames 4 and 30.
