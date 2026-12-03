# Native draw and zoom controls

The plain and stage-instrumented projectM reference from the projectm-sys 1.2.2 crate produced identical RGB frames from 1 through 120 on Apple M4 Pro at 640 × 400. All 119 feedback and blur transitions matched the preceding stored textures byte for byte. The plain frame-120 PPM has SHA-256 `550f2a34d016f8d6a18311283cfaeb0620c5362c9d6e48fb4a5d7b6ea3bc9dbd`. [Sequence and draw hashes](native-controls.json)

| Frame | Warp pixel | Native filtered red × 255 | Native red before store × 255 | Native byte |
| ---: | --- | ---: | ---: | ---: |
| 50 | (148, 372) | 154.187503 | 151.370623 | 151 |
| 96 | (560, 351) | 93.062501 | 90.856879 | 91 |

OpenGL transform feedback captured the warp shader's existing outputs. The reference produced 825 distinct grid vertices per frame. Separate RG32F programs captured interpolated UV, primary sample UV and filtered/decayed red through the unused motion-vector target. Each program preserved all five ordinary RGB checkpoints. [Source pixels, UVs and incident triangles](warp-samples.json)

The original uses a positive, frame-dependent zoom and a unit zoom exponent throughout this replay. The centered, unrotated CPU model from the previous investigation was rerun with native mesh inputs and uniforms. One experiment replaced only its inverse zoom with the result of a separate Metal compute shader. Each GPU input was the binary32 zoom, exponent and radius from the draw. At frame 50 the GPU log2/exp2 evaluation raises the inverse one ULP versus JavaScript. At frame 96 it lowers it one ULP. Both results reproduce every Y coordinate of the two incident triangles. Frames 19, 23 and 33 retain their prior results. [Independent shader](metal-zoom.mm) · [Inputs and results](zoom-model.json)

| Inverse zoom used by centered model | Exact X of 99,000 | Exact Y of 99,000 |
| --- | ---: | ---: |
| CPU float reciprocal | 89,686 | 89,852 |
| Metal direct reciprocal | 89,972 | 89,998 |
| Metal fast exp2 of negative exponent times log2 | 98,992 | 98,981 |
| Metal fast powr of zoom to negative exponent | 98,992 | 98,981 |

At each frame, a search over the CPU reciprocal and its two neighboring float32 values in either direction produced a unique best fit to the unmodified native mesh. The Metal exp2 result selected that value at all 120 frames. It equaled the CPU reciprocal on 98 frames, fell one ULP below it on 15 and exceeded it by one ULP on seven.

The 27 residual coordinates measure the entire reduced model, including its CPU trigonometric calculations. This experiment did not isolate their origins. It qualifies the calculation on this M4 Pro and this preset. Its native source renders the chained powers and reciprocal in the warp vertex shader. A separate diagnostic exposed four extra outputs (zoom, exponent, powered zoom and reciprocal). That diagnostic preserved all checkpoint images, yet its emitted Y coordinates at frame 96 matched the unmodified shader at only 1,867 of 4,608 submitted vertices. Frame 50 retained all 4,608. The all-frame comparison above uses only the original output varyings.

## Reproduce on macOS

Use the [frame-39 native procedure](../tiling-frame-39/NATIVE.md#reproduce) to obtain the pinned crate, original, dependencies and plain runner. The exact crate SHA-256 is `25cefe874b73cb8da95def230af489949f0b9e77788e1777eaf345c860d6ca5a`. Apply its first four stage instrumentation steps, then run the additional command below before building and linking the stage harness. Use fresh source and output directories. Supply the original by path.

```sh
dir="$PWD/verification/classic/tiling-frame-120"
previous="$PWD/verification/classic/tiling-frame-39"
python3 "$dir/native-probe.py" "$src"
```

Repeat the previous procedure's plain and stage runs with `WIDMO_ALL_FRAMES=1`. Use the new verifier to check the entire sequence.

```sh
python3 "$dir/verify-native.py" "$out/plain" "$out/native" > "$out/native-controls.json"
cmp "$dir/native-controls.json" "$out/native-controls.json"
```

Create a separate float harness from the stage source. After applying both steps below, rebuild, install and link the standard harness as `float_reference`. Set `baseline` to a checkout of Widmo at `042712c6fcea53de3d118ab7b253429f001aba09` with its Bun dependencies installed.

```sh
patch -d "$src" -p1 < "$previous/warp-vertex.patch"
python3 "$dir/select-vertices.py" "$src"
# Rebuild and link float_reference as in the previous procedure.
export WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets"
for f in 50 96; do
  WIDMO_PROBE_FRAME="$f" python3 "$previous/capture-vertices.py" "$float_reference" "$preset" "$out/native" "$out/float-$f"
done
python3 "$dir/mesh-evidence.py" "$out" "$baseline" "$preset" > "$out/warp-samples.json"
cmp "$dir/warp-samples.json" "$out/warp-samples.json"
python3 "$dir/sample-history.py" "$float_reference" "$preset" "$out/plain" "$out/uv-history"
mkdir "$out/full-vertices"
WIDMO_VERTEX_OUTPUTS="$out/full-vertices" WIDMO_MESH_INPUTS="$out/full-vertices" WIDMO_TRACE="$out/full-vertices/signals.f32" "$float_reference" "$preset" "$out/full-vertices"
clang++ -std=c++17 -Wno-deprecated-declarations -framework Foundation -framework Metal "$dir/metal-zoom.mm" -o "$out/metal-zoom"
python3 "$dir/verify-zoom.py" "$out" "$out/metal-zoom" > "$out/zoom-model.json"
cmp "$dir/zoom-model.json" "$out/zoom-model.json"
```
