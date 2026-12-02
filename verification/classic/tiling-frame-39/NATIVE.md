# Native control for the frame-39 traceback

The reference records the original preset's draw attachments through frame 39 at 640 × 400 on Apple M4 Pro. Its 120 final PPMs and input signal bytes match a separate run of the plain pinned projectM executable. In all 38 transitions, incoming feedback equals the preceding post-overlay texture and incoming blur1 equals the preceding blur1 byte for byte. [Control hashes](native-controls.json)

The stages are top-down RGBA8. `warp` precedes the custom shape. `fill` follows its colored triangle fan. `shapes` includes its outline. `basic` includes both channels and all four thick copies of the basic waveform. `overlay` is the composite input. The preset disables custom waves and draws one custom shape instance per frame. Blur1 and prior1 are 160 × 100. The first incoming blur1 texture has no allocation.

An independent probe captures the actual vertex shader outputs with OpenGL transform feedback. Each submitted vertex contributes its four clip coordinates and four primary/original UV components. The 4,608 submitted vertices consistently identify 825 unique grid points. A second readback captures the warp fragment's variables in an RG32F auxiliary render target. For this original, motion vector alpha is zero. The three diagnostic programs preserve the five canonical PPM checkpoints. Adding transform feedback alone also preserves all 256,000 interpolated mesh UV pairs at all three intervention frames.

| Frame and warp texel | Four incoming red values, top row first | Native filtered red × 255 | Native red before store × 255 | Native stored red | Earlier Widmo red, matched incoming textures |
| --- | --- | ---: | ---: | ---: | ---: |
| 19 at (583, 156) | 0, 255 / 0, 170 | 178.687494 | 175.625618 | 176 | 175 |
| 23 at (74, 156) | 180, 180 / 0, 0 | 23.937500 | 22.423125 | 22 | 23 |
| 33 at (56, 201) | 0, 0 / 22, 7 | 20.937500 | 19.453125 | 19 | 20 |

The exact native mesh UV, final sampling UV, triangle corners and filtered values are retained for all three sources. The earlier Widmo CPU transform differed from native at one or both axes of each triangle. The reduced model reproduces both UV components at every one of the nine causal corners. For this original's centered, unrotated mesh it narrows the zoom reciprocal, rounds the centered coordinate after applying zoom and then aspect/stretch, rounds the addition of the combined warp displacements, and applies inverse aspect with a pre-rounded half-texel bias. It carries one one-ULP residual at the frame-23 grid vertex (9, 9). Its results cover these three original frames. [Exact samples and counts](warp-vertices.json) · [Model and checks](verify-vertices.py)

| Frame | Earlier Widmo exact X / Y, of 825 each | Reduced model exact X / Y |
| --- | ---: | ---: |
| 19 | 459 / 231 | 825 / 825 |
| 23 | 442 / 214 | 825 / 824 |
| 33 | 454 / 242 | 825 / 825 |

The native source sets zoom, translation, stretch, radius, rotation and warp parameters in `PerPixelMesh::CalculateMesh`, and applies them in `PresetWarpVertexShaderGlsl330.vert`. The equivalent CPU expression depends on compiler arithmetic and contraction. A diagnostic that exported intermediate variables on additional shader varyings changed the final UVs. The values retained here come from capturing the original shader's existing outputs. At frame 23, replacing the three triangle corners with their native Y values corrects the stored red byte. The same substitution with both axes leaves the frame-19 and frame-33 source bytes unchanged. [Vertex substitution results](fragment-observations.json)

## Reproduce

Start with the pinned crate, original preset collection, native reference harness and synthetic stereo input in the [collection procedure](../RESULTS.md#reproduce-the-collection-run-on-macos). The original has SHA-256 `0feb561573fa97f3172ed715e98efe729fa2bfb7f65a658bdbac2521ddfb6ae1`. In a fresh extracted native tree, run the standard `verification/native/instrument.py` step. Then apply the following probes before the ordinary Release CMake build and harness link.

```sh
evidence="$PWD/verification/classic"
dir="$evidence/tiling-frame-39"
patch -d "$src" -p1 < "$evidence/acid-angel-peaks/native.patch"
python3 "$evidence/tiling-the-tube/native-probe.py" "$src"
patch -d "$src" -p1 < "$evidence/tiling-six-pixels/native.patch"
python3 "$dir/native-probe.py" "$src"
```

Set `plain` to the plain pinned executable, `traced` to this traced executable, `preset` to the original path and `out` to an empty directory. Leave the replay injection variables unset.

```sh
mkdir -p "$out/plain" "$out/native"
export WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets"
WIDMO_ALL_FRAMES=1 WIDMO_TRACE="$out/plain/signals.f32" "$plain" "$preset" "$out/plain"
WIDMO_ALL_FRAMES=1 WIDMO_TRACE="$out/native/signals.f32" WIDMO_STAGES="$out/native" WIDMO_SHAPE_FILL="$out/native" "$traced" "$preset" "$out/native"
python3 "$dir/verify-native.py" "$out/plain" "$out/native" > "$out/native-controls.json"
cmp "$dir/native-controls.json" "$out/native-controls.json"
```

For transformed vertices and sampling values, add `warp-vertex.patch` to the same traced source, rebuild and install. Use the relinked harness as `traced`. Export the comparison mesh from renderer baseline `184c5a1` with the retained TypeScript file in its same checkout-relative directory. The vertex probe and extraction were reapplied and rerun. Their three raw RG32F images for each reporting variant, all three sets of transformed vertices and the summarized JSON reproduced the retained results.

```sh
patch -d "$src" -p1 < "$dir/warp-vertex.patch"
# Rebuild/install libprojectM and link its harness as above.
python3 "$dir/capture-vertices.py" "$traced" "$preset" "$out/native" "$out/uv"
bun "$dir/export-mesh.ts" "$preset" "$out/widmo-grid.json"
python3 "$dir/verify-vertices.py" "$out/native" "$out/uv" "$out/widmo-grid.json" > "$out/warp-vertices.json"
cmp "$dir/warp-vertices.json" "$out/warp-vertices.json"
```
