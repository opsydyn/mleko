# Acid Angel samples nearly identical locations at frame 9

The maximum distance between the two warp coordinates was **0.000124 source texels** across all 256,000 output pixels. The earlier [same-input warp replay](../acid-angel-sequence/RESULTS.md) had 1.375% of pixels differing by more than 16 RGB levels. Under identical base-level bilinear sampling with repeat addressing, the measured coordinate differences could change an 8-bit channel by at most **0.042 levels before output rounding**. This rules out UV displacement alone under those sampling assumptions. The actual source of the residual colour difference is still open.

| Frame-9 displacement in source texels | Mean | 99th percentile | Maximum |
| --- | ---: | ---: | ---: |
| Horizontal | 0.0000200 | 0.0000763 | 0.0001144 |
| Vertical | 0.0000159 | 0.0000477 | 0.0000477 |
| Two-dimensional distance | 0.0000298 | 0.0000799 | 0.0001240 |

The maximum was at output pixel (560, 214), measured from the top left. Native UVs were outside the base texture tile at 2,956 pixels; both engines selected the same integer tile at every pixel. Tile agreement measures coordinates before sampler addressing. [Full statistics and map hashes](acid.json)

## Measurement and controls

The original preset (SHA-256 `81654bb9a443cdb571201a87ebe1c2970bf49591a54593757cd4fb3eed871255`) reads `tex2D(sampler_fw_main, uv).xyz` and leaves the UV unchanged. Both engines ran at 640 × 400 with the reference synthetic audio and manual 60 Hz clock on Apple M4 Pro.

ProjectM 4.1.3 already writes the warp fragment's interpolated `_uv.xy` to its second attachment. The probe raised that attachment from RG16F to RG32F and read it directly after the mesh draw, reversing OpenGL framebuffer rows. The WebGPU probe added an RG32F attachment to the same draw that samples the history texture, writing the fragment's `m_uv` alongside its normal colour. The maps contain raw floating-point coordinates before wrapping, one pair per output pixel. In separate uninstrumented runs, each engine’s frame-9 colour capture was byte-identical to its corresponding instrumented capture.

The [identity preset](identity.milk) checks orientation, scale and half-texel convention. Both maps followed the expected asymmetric 640 × 400 coordinate ramp (pixel centre plus the shader's half-texel translation) within 0.00133 source texels at every pixel. [Identity measurements](identity.json)

The bilinear bound uses the largest possible 8-bit change between adjacent texels, 255, for each axis. For every pixel we computed 255 × (absolute horizontal displacement + absolute vertical displacement), using source-texel units. This calculation does not assume that either engine actually used the expected sampler or colour conversion. Testing both samplers with the same high-contrast texture at the captured UVs would distinguish sample-value differences from later colour writes.

## Reproduce

1. Follow the [native reference build](../../native/build.sh) through its existing deterministic instrumentation. Apply [native.patch](native.patch) in the extracted libprojectM root before configuring CMake. Finish building and linking the reference executable.
2. Run a fresh native process per preset, setting `MLEKO_UV_TRACE` to the output file, `MLEKO_TRACE` to a separate signals file and `MLEKO_TEXTURE_DIR` to the Mleko assets directory. Supply the original Acid Angel file and then the identity fixture using separate output directories. Set `MLEKO_ALL_FRAMES=1` to retain frame 9’s presented image for the colour control.
3. In an isolated checkout of Mleko at `e413d13`, apply [browser.patch](browser.patch), build the playground and run the hardware probe with the absolute preset path in `MLEKO_STAGE_PRESET`. Use separate Playwright output directories:

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts trace-uv.spec --output "$output"
```

4. Compare the two 2,048,000-byte little-endian RG32F files. Use the identity flag only for the control preset:

```sh
python3 measure.py "$native_acid/uv.f32" "$browser_acid/uv.f32"
python3 measure.py "$native_identity/uv.f32" "$browser_identity/uv.f32" --identity
```

5. For the colour control, repeat with the standard native build and with the unpatched WebGPU renderer, stepping the same preset to frame 9 and taking the same canvas screenshot. Compare each renderer's instrumented output with its own baseline. The probes only run in the verification builds.

The [sample and storage comparison](../acid-angel-sampler/RESULTS.md) tests the two address modes on the original frame and a shared high-contrast fixture.
