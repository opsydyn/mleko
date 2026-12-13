# Acid Angel's frame-9 warp disagrees at the texture edges

With identical source bytes and the original Acid Angel preset, projectM 4.1.3 samples its main texture with effective linear clamp-to-edge behaviour. Mleko samples it with linear repeat. The preset uses `sampler_fw_main` and sets `bTexWrap=0`. At 640 × 400, 3,990 bilinear footprints touch a texture edge. All sample differences exceeding 16 RGB levels lie within those footprints. [Original feedback comparison](original.json) · [Synthetic comparison](synthetic.json)

| Source texture | Native wrap flag | Pixels differing by over 16 at sample | Pixels differing by over 16 after storage | Maximum stored RGB difference |
| --- | ---: | ---: | ---: | ---: |
| Synthetic stripes and ramp | 0 | 3,990 | 3,990 | 206 |
| Original native feedback | 0 | 3,521 | 3,519 | 151 |
| Synthetic stripes and ramp | 1 | 0 | 0 | 1 |
| Original native feedback | 1 | 0 | 0 | 1 |

Only the native preset's wrap flag changed in the last two rows. The native UV pairs were byte-identical under both settings. The same original Mleko captures serve as the repeat-addressed comparison in all four runs. Both engines read back exactly the injected source bytes. Their largest individual float-to-storage rounding error was 0.5 of an 8-bit level. The standard native warp and Mleko native-input replay reproduced both previously recorded frame-9 warp RGB images byte for byte. [Wrap-on synthetic results](wrap-on-synthetic.json) · [Wrap-on feedback results](wrap-on-original.json) · [Previous warp images](../acid-angel-sequence/RESULTS.md)

## What the probe measures

The original warp returns the sampled RGB after subtracting zero. The verification builds duplicate that fragment result into RGBA32F alongside the ordinary colour output and copy both before overlays. ProjectM reuses its motion-vector attachment for the measurement. Acid Angel has zero motion-vector alpha. Native rows are reversed for the output attachments and left in texture-coordinate order for the sampled feedback. The same fixed-step synthetic audio and Apple M4 Pro hardware were used as in the [UV comparison](../acid-angel-uv/RESULTS.md).

The independent CPU calculation evaluates base-level bilinear lookup at the native UVs using each address mode. On the high-contrast fixture the maximum error against native clamp and Mleko repeat is below 0.72 RGB levels, with zero pixels over 16 in both cases. Trying the opposite modes produces 3,990 over-threshold pixels for each engine. In the pinned native source, `MilkdropPreset/PerPixelMesh.cpp` binds its per-pixel sampler to unit zero before the mesh draw, choosing repeat or clamp from the current per-frame wrap value. This trace establishes the effect for Acid Angel's warp. Other texture units, composite samplers and presets require independent coverage before applying a compatibility change.

## Reproduction

Use clean worktrees at Mleko `fb886d6` and the original preset identified in the [preceding trace](../acid-angel-uv/RESULTS.md). Apply the [native probe](native.patch) in the pinned projectM source after its standard deterministic instrumentation, then finish the [reference build](../../native/build.sh). Apply the [browser probe](browser.patch) to Mleko and run `bun run build`. Use fresh output directories and a fresh reference process for each capture.

1. Generate the 640 × 400 RGBA8 texture using `python3 fixture.py > fixture.rgba`. It alternates red by column and green by row and gives blue an asymmetric ramp.
2. Set `MLEKO_CAPTURE` to the native output directory, `MLEKO_TRACE` to a separate signals filename and `MLEKO_TEXTURE_DIR` to Mleko's assets directory. Run the native reference with the preset and output directory as its two positional arguments. With `MLEKO_INPUT` unset it captures the real feedback. Repeat with `MLEKO_INPUT` pointing to the fixture. In a separate run set `MLEKO_UV_ONLY=1` to obtain native U,V in the first two lanes of its `fragment.f32`. Unset that flag for all colour captures.
3. Run `bunx playwright test -c apps/playground/playwright.config.ts trace-uv.spec --output "$out"` with `MLEKO_STAGE_PRESET` pointing to the original and `MLEKO_INPUT` pointing to the native `input.rgba` for each case. Both inputs are injected immediately before frame 9's warp.
4. For the control, make a disposable copy of the preset replacing only `bTexWrap=0` with `bTexWrap=1`. Repeat both native captures with the same injected textures and the separate UV capture. Verify the U,V lanes match the original run.
5. Run `python3 measure.py "$native_output" "$browser_test_directory" "$native_uv/fragment.f32"` for each pair. All files use top-down pixel order and the floating-point files are little-endian RGBA32F. The metric counts a pixel once when any RGB channel differs by more than 16 levels.
