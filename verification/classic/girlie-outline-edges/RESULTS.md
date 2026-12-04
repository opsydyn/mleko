# Six outline edges of girlie affairs

Replaying shape 0 at frame 30 over its native fill attributed the four outliers to two near-diagonal edges. The experiment used the original’s synthetic audio, 640 × 400 on an Apple M4 Pro and projectM 4.1.3. Edge numbers are zero-based in native draw order, including the closing edge from vertex 5 to vertex 0.

| Pixel (top-down) | First differing edge | Native edge alpha | Widmo alpha, own vertices | Widmo alpha, native vertices | Finding |
| --- | ---: | ---: | ---: | ---: | --- |
| (344, 178) | 4 | 0 | 106 | 106 | Native leaves the fill untouched. Vertical-axis coverage reproduces the empty sample. |
| (349, 183) | 4 | 105 | 0 | 0 | Vertical-axis coverage with native vertices gives 106. |
| (335, 187) | 1 | 0 | 151 | 0 | Substituting native endpoints changes Widmo’s major-axis choice and removes the extra fragment. |
| (340, 191) | 1 | 0 | 104 | 0 | Both renderers already agree after edge 0. Widmo adds a second fragment with its own endpoints. |

Native pre-blend samples came from individual smooth OpenGL lines drawn with blending disabled onto transparent RGBA8. For an absent fragment the capture stays transparent. At the shared corner (340, 191), the native fill began at (0, 0, 0, 191). Edge 0 contributed alpha 128 in both renderers and both produced (95, 75, 70, 159). Edge 1 left that pixel untouched natively. Widmo’s extra coverage changed it to (134, 105, 99, 136).

## Controls

The probe captured the exact six float positions and border color at upload. Six consecutive native GL_LINES draws reproduced the entire original GL_LINE_LOOP attachment byte-for-byte. Using the ordinary Widmo endpoints in the standalone hardware replay reproduced the entire integrated WebGPU outline attachment byte-for-byte. The draw background, blend factors, dimensions and edge order remained fixed.

| WebGPU replay against the native outline | RGB outliers in 256,000 pixels | Peak RGB error |
| --- | ---: | ---: |
| Widmo endpoints, production shader | 4 | 93 |
| Native endpoints, production shader | 2 | 79 |
| Native endpoints, vertical-axis coverage on edge 4 only | 0 | 1 |
| Native endpoints, horizontal-axis coverage on every edge | 21 | 135 |
| Native endpoints, vertical-axis coverage on every edge | 20 | 132 |

For edge 1 the horizontal and vertical spans differ by less than one millionth of a pixel. With Widmo’s input coordinates its shader selects the vertical major axis. With projectM’s coordinates it selects horizontal. Edge 4 selects horizontal with either set of input coordinates, but the native coverage at these samples agrees with the vertical control. That observation does not establish a general axis rule for OpenGL or other GPUs.

An independent WebGPU draw blended the six native RGBA8 coverage samples in order over the native fill using production source-alpha factors for both RGB and alpha. Across the 24 edge/pixel combinations, every cumulative channel stayed within one level of native. Pre-blend quantization limits this control to byte precision. [Native prefix draws and isolated coverage](native.json) · [WebGPU geometry and axis controls](web.json) · [Blend-only observations](blend.json)

The two hardware probes repeated with identical outputs. This diagnostic changes no shipping renderer behavior. The ordinary corpus remains at **431 matches, 54 visual divergences and 67 import failures**. To test a general correction, sweep both near-diagonal slope directions through subpixel endpoint positions on the native GPU, then test the inferred rule on held-out rotations before replaying affected originals.

## Reproduction

Start with the [instrumented native build from the shape-0 study](../girlie-shape/RESULTS.md#reproduction) and apply [the six-edge patch](native.patch). Rebuild the native runner’s library. Use the original preset and an absolute scratch path for EDGE_ROOT. The native dump records clip-space positions with projectM’s projection applied; its decimal output retains float32 round-trip precision.

```sh
study=verification/classic/girlie-outline-edges
for mode in blended coverage; do
  dest="$EDGE_ROOT/$mode"
  mkdir -p "$dest"
  (
    unset GIRLIE_COVERAGE
    if [ "$mode" = coverage ]; then export GIRLIE_COVERAGE=1; fi
    GIRLIE_EDGES=1 ORB_FRAME=30 WIDMO_ORB_DRAWS="$dest" WIDMO_TRACE="$dest/signals" WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" "$reference" "$EDGE_PRESET" "$dest"
  )
done
cmp "$EDGE_ROOT/blended/edge-5.rgba" "$previous_shape_study/original/shape-0.rgba"
cmp "$EDGE_ROOT/blended/shape-fill.rgba" "$previous_shape_study/original/shape-fill.rgba"
cp "$study/edges.spec.js.in" apps/playground/browser/girlie-edges.spec.js
cp "$study/blend.spec.js.in" apps/playground/browser/girlie-edge-blend.spec.js
bun run build
export EDGE_ROOT EDGE_PRESET
bunx playwright test -c apps/playground/playwright.config.ts girlie-edge
cmp "$EDGE_ROOT/web.json" "$study/web.json"
cmp "$EDGE_ROOT/blend.json" "$study/blend.json"
```
