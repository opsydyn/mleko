# MilkDrop lum in warp and composite shaders

projectM 4.1.3 defines lum(x) as a dot product with RGB coefficients (0.32, 0.49, 0.29) in PresetShaderHeaderGlsl330.inc. The coefficients sum to 1.10, so half-gray gives 0.55, or 140 on an 8-bit render target. Mleko emits this dot product as a scalar WGSL expression. It splats a scalar input, zero-fills the blue lane of a two-component input, and gives alpha zero weight in a four-component input.

The [authored fixture](../../fixtures/shader-luminance.milk) presents six bands with different channel orders. Native captures preserved these center RGB values at frames 1, 30, 60, 90 and 120 on Apple M4 Pro. The hardware regression samples each band to within one RGB level.

| Stage | Basis colors | Two asymmetric colors and half-gray | Scalar, float2 and float4 |
|---|---|---|---|
| Warp | 82, 125, 74 | 105, 123, 140 | 70, 116, 124 |
| Composite, permuted | 74, 82, 125 | 140, 105, 123 | 124, 70, 116 |

Independent native probes gave 70 for scalar 0.25, 116 for (0.2, 0.8), and 124 for (0.2, 0.8, 0.1). Appending alpha 0.9 or 0.2 to that RGB triplet yielded the same 124. The pre-change renderer failed the fixture on import with an unsupported lum symbol.

## Original collection

The 29 affected originals contained 77 calls across 37 shader stages. Eleven used lum only in composite, ten only in warp, and eight in both. Twelve newly importable presets completed all five checkpoints against fresh native captures at 640 × 400 with the standard synthetic stereo signal. Seven met all four image criteria. Five diverged. The remaining seventeen advanced to a different import diagnostic. The table gives each result and the first failing checkpoint where applicable.

| Original | Outcome |
|---|---|
| Aderrasi + Flexi - Airhandler (Last Breath - Calm) [moebius morbid vision edit] | Matched all five |
| Flexi + Geiss - Bipolar vs. Reaction Diffusion mix | Matched all five |
| Flexi + Martin - dive | Unsupported shader statement int mask = (c.y>0) |
| Flexi + fiShbRaiN - witchcraft [complex terraforming] | Matched all five |
| Flexi - smashing fractals [acid etching mix] | Unsupported shader symbol hue_shader |
| Flexi, fishbrain + Martin - witchery | Unsupported shader symbol rad |
| Flexi, fishbrain, Geiss + Martin - tokamak witchery | Unsupported shader symbol rad |
| Geiss - Drop Shadow 1 | Unsupported shader symbol frame |
| Goody - Blame Hoffman | First divergence at frame 30 |
| Goody - Clouded Reason - revisited | First divergence at frame 30 |
| Goody - Lights in the Sky | Matched all five |
| Martin - wire dance | Unsupported shader symbol roam_cos |
| Rovastar + Flexi - Hurricane Nightmare (Moebius Mix) | First divergence at frame 60 |
| Rovastar + Geiss - Snapshot Of Space (LSB mix) | First divergence at frame 30 |
| Stahlregen & AdamFx + Eo.S + Flexi + Geiss + Phat + Rovastar + Zylot - Fractopia Kaleidoscope | Unsupported shader symbol rad |
| Stahlregen & Eo.S + Geiss + ORB + Phat - Fruitsticks (Flexi-Tex Shader) | Unsupported shader symbol roam_sin |
| Stahlregen & bdrv + fiSHbRAiN + flexi + Geiss + shifter - Starcraft (Hyperion RMX V3) | Matched all five |
| Stahlregen + martin + others - Psychedelic Metal Flower | Unsupported shader symbol rand_preset |
| fed - slowfast 1.1 | First divergence at frame 30 |
| flexi - color strike | Matched all five |
| martin + suksma + fed + goody and others - blarfff [Zebra puke mash-up by Stahlregen] | per_frame: Error: Unsupported animated parameter echo_alpha |
| martin - deep blue | Undeclared texture sampler sampler_noise_hq |
| martin - lightning [Goody tunnel artifact tweak] | Unsupported shader symbol rad |
| martin - mucus cervix | Undeclared texture sampler sampler_noise_hq |
| martin - no religion | Undeclared texture sampler sampler_noise_hq |
| martin - this beautiful planet | Unsupported nested shader block or initializer |
| martin - tiling the tube | Unsupported shader symbol ang |
| martin - volcano | Unsupported shader statement double2 zz = float2(dx,dy) |
| shifter + geiss - neon pulse (glow mix) | Matched all five |

All 552 preset digests were checked. Previously importable presets produced the same render stages and retain their earlier outcomes. The [updated ledger](corpus.json) records 148 matched, 140 divergent and 264 import errors. The [native](color-strike-native-120.png) and [Mleko](color-strike-mleko-120.png) frame-120 images show flexi’s color strike. The five visual divergences made the corpus comparison exit nonzero. No case was skipped. Native capture completed with the previously observed GL 0x500 and unloadable-texture warnings.

Type checking, lint, formatting, dead-code checks, 320 unit tests and all 34 standard hardware browser cases passed.

## Reproduction

Use the [pinned native build and original collection](../RESULTS.md#reproduce-the-collection-run-on-macos) and an existing directory for the native fixture capture.

```sh
MLEKO_TRACE="$fixture_output/signals.f32" "$native" verification/fixtures/shader-luminance.milk "$fixture_output"
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'matches native luminance weights'
python3 verification/native/batch.py "$presets" "$native" "$output" \
  --baseline verification/classic/shader-aspect/corpus.json \
  --select '^Unsupported shader symbol lum$'
```
