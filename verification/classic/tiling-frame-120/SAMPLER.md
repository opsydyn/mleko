# Fixed-coordinate controls for the two warp draws

At each origin, both renderers produced the same stored red when given the same four source texels and the same UV. Substituting Mleko’s observed UV for projectM’s reproduced the one-level red change in each original draw. The controlled fixture keeps the source static and supplies the measured UV through the EEL-to-shader `q1` and `q2` uniforms. [Four source footprints and UVs](sampler-inputs.json) · [Original warp measurements](warp-samples.json)

| Origin in the original | UV supplied to both renderers | Filtered red × 255 from the 24-bit capture | Stored red on both |
| --- | --- | ---: | ---: |
| Frame 50, (148, 372) | projectM | 154.187503 | 151 |
| Frame 50, (148, 372) | Mleko | 154.687496 | 152 |
| Frame 96, (560, 351) | projectM | 93.062494 | 91 |
| Frame 96, (560, 351) | Mleko | 92.687499 | 90 |

Each of the four controls also samples a grid of 64 UV offsets from −3 through +4 units of 1/4096 texel in each axis. All 256 comparisons matched in both packed coordinate lanes, packed filtered red and decayed red stored in RGBA8. Four point samples per control verified the incoming red bytes. The representative result for the observed UV is the cell with phase `[0,0]`. The 24-bit capture resolves approximately 0.000015 red levels. [Grid measurements](sampler-results.json)

## Reproduction

Use a disposable checkout of the ordinary baseline at `042712c6fcea53de3d118ab7b253429f001aba09`, a hardware WebGPU browser, and the pinned native reference. Set `ev` to this evidence directory, `out` to an absolute scratch directory and `plain` to the reference executable. Both renderers capture fixture frame 39. The two original frame numbers identify which historical observations supply the fixture constants.

```sh
helpers="$ev/../tiling-frame-39"
python3 "$helpers/sampler-controls.py" "$out/fixtures" "$ev/sampler-inputs.json"
mkdir -p "$out/native-scratch" "$out/webgpu"
for f in "$out/fixtures"/*.milk; do
  name=$(basename "$f" .milk)
  mkdir -p "$out/native/$name"
  MLEKO_ALL_FRAMES=1 MLEKO_TRACE="$out/native-scratch/signals.f32" \
    "$plain" "$f" "$out/native-scratch"
  cp "$out/native-scratch/39.ppm" "$out/native/$name/39.ppm"
done
cp "$helpers/values.spec.ts" apps/playground/browser/
MLEKO_TAP_PROBES="$out/fixtures" MLEKO_TAP_OUT="$out/webgpu" MLEKO_TAP_FRAME=39 \
  bunx playwright test -c apps/playground/playwright.config.ts values.spec.ts
bun "$helpers/measure-sampler.mjs" "$out/native" "$out/webgpu" "$ev/sampler-inputs.json" \
  > "$out/sampler-results.json"
cmp "$ev/sampler-results.json" "$out/sampler-results.json"
```
