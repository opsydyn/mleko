# Two warp texels explain the 92 frame-120 outliers

The unmodified original on Mleko's baseline produced 92 pixels with a channel error above 16 at frame 120. The maximum error was 122. Two earlier warp draws account for every failed coordinate. The browser used Chrome WebGPU on an Apple M4 Pro at 640 × 400, the manual clock and the synthetic audio fixture. Each intervention used a fresh import and independent playback. Every replaced texture was read back from the GPU and compared byte for byte before playback continued. [Individual RGB values, family membership, shader floats and replay results](browser-causality.json)

| First differing draw | Top-left warp texel | Mleko → projectM red | Restored frame-120 coordinates | Remaining maximum error |
| --- | --- | ---: | ---: | ---: |
| Frame 50 warp | (148, 372) | 152 → 151 | 41 | 80 |
| Frame 96 warp | (560, 351) | 90 → 91 | 51 | 122 |
| Both in the same playback | Both texels | Two red-byte writes | 92 | 14 |

Each independent single-byte intervention left exactly the other family. For the combined control the browser captured frame 96 after correcting frame 50. On a fresh playback it repeated the frame-50 correction and changed one red byte in that inherited frame-96 texture. This preserves the consequences of the first intervention through the second draw. The final image had 164 pixels with a nonzero RGB difference, all within tolerance. [Byte controls](browser-causality.json)

## Temporal and spatial isolation

The 119 temporal controls each replaced one preceding frame's completed overlay with its projectM counterpart. Replacing frames 1–49 restored zero failed coordinates. Replacing any frame from 50–95 restored the same 41. Every replacement from 96–119 restored all 92. At frame 120 itself, replacing incoming feedback restored all 92 with maximum error 9. Replacing either the incoming or current blur texture alone left all 92.

At frame 50, supplying native incoming feedback and previous blur together restored zero final positions. Replacing the warp output restored 41. At frame 96, the corresponding two controls restored 41 and 92. Later shape fill, outline, basic waveform and final overlay substitutions reproduced the effect of replacing the warp at either onset. Even with matched incoming textures the full RGB warp attachments differed at 35 texels on frame 50 and ten on frame 96. Tracing native sampling footprints from the failed screen coordinates identified the responsible texel in each draw. [Temporal and stage controls](browser-causality.json) · [Sample ancestry](ancestry.json) · [Composite footprints](composite-footprints.json)

## Vertex, interpolation and filtering

At both source pixels, replacing only the interpolated mesh Y with the native float restored the associated family. Replacing only the primary sampler Y had the same effect. X-only controls retained the baseline result. Substituting the three incident native vertex Y values also restored the family, on ordinary history and matched incoming textures. Using all 825 Y values produced the same result. Applying the two triangle corrections on frames 50 and 96 in one ordinary playback restored all 92 final coordinates.

| Frame | Browser mesh Y | Native mesh Y | Browser primary sample Y | Native primary sample Y |
| ---: | ---: | ---: | ---: | ---: |
| 50 | 0.9287767410278320 | 0.9287768006324768 | 0.9303954243659973 | 0.9303954839706421 |
| 96 | 0.8817827701568604 | 0.8817827105522156 | 0.8788818120956421 | 0.8788817524909973 |

Those float32 values were read from the hardware shader at the selected screen location in separate debug passes. The six stored channels contain mesh X/Y, primary-sample X/Y, filtered red and decayed red. The displayed original and all causal replay scores retain the normal color shader. The single corner (8, 22) sufficed on frame 50 and (28, 21) sufficed on frame 96. The evidence file also includes all other single and two-corner Y controls, ordered by the three vertices in the native triangle record. The fixed-UV control separately checks filtering and quantization over neighboring phases. [Float and triangle substitutions](browser-causality.json) · [Native incident triangles](warp-samples.json) · [Fixed-UV sampler controls](SAMPLER.md) · [Native zoom arithmetic](NATIVE.md)

## Reproduction

Set `evidence` to this directory, `work` to the absolute native output root, and `preset` to the absolute path of the original. The native producer writes top-row-first RGBA8 images into `$work/native` and unquantized triangle output into `$work/float-{50,96}/mesh`. Start in a disposable checkout of `042712c6fcea53de3d118ab7b253429f001aba09`. The probe reuses the frame-39 measurement code and applies the stage hooks only to that checkout. [Native recording procedure](NATIVE.md)

```sh
python3 "$evidence/browser-probe.py" "$PWD"
python3 "$evidence/browser-cases.py" "$work/cases" "$work"
bun install --frozen-lockfile
bun run build

export MLEKO_STAGE_PRESET="$preset"
export MLEKO_TRACE_WORK="$work" MLEKO_NATIVE_DIR="$work/native" MLEKO_FRAME=120
config=apps/playground/playwright.config.ts
export MLEKO_STAGES=warp,overlay,blur1
bunx playwright test -c "$config" causal120.spec.js -g 'natural sequence' --output "$work/sequence-tests"
unset MLEKO_STAGES
MLEKO_FRAMES=50,96,120 bunx playwright test -c "$config" causal120.spec.js -g 'natural sequence' --output "$work/full-stage-tests"

for group in sweep stages bytes floating corners; do
  MLEKO_BATCH="$group" MLEKO_CASE_FILE="$work/cases/$group.json" \
    bunx playwright test -c "$config" causal120.spec.js -g 'isolate' --fully-parallel --workers=3 --output "$work/test-$group" || exit 1
done
python3 "$evidence/browser-measure.py" "$work" "$work/cases" > "$work/browser-causality.json"
cmp "$evidence/browser-causality.json" "$work/browser-causality.json"
```

Each sweep entry records the replaced frame, the complete set of origin families restored, the remaining over-tolerance count, maximum error, mean absolute RGB error and count of pixels with any unequal channel. The verifier reconstructs both families from the independent byte interventions, checks their disjoint union against the baseline positions and checks every sweep and control for additional failed coordinates. Omitting the optional native-output argument to the case generator runs the triangle controls without generating the 825-vertex grid controls. That shorter run produces a different-sized report.
