# Frame-3 tangent attenuation in gentle happiness

The first difference is the scale applied to decoded blur, before the tangent argument is complete. With native history and old blur uploaded and read back byte-for-byte, luminance and decoded red blur matched across all 256,000 raw warp fragments. All twelve RGB witnesses had the same blur and the same tangent inputs within each renderer. Across this frame the three decoded blur channels were identical.

| Frame-3 red-channel observation | Different texels before | After | Different at original twelve, before → after |
| --- | ---: | ---: | ---: |
| Luminance | 0 | 0 | 0 → 0 |
| Decoded blur | 0 | 0 | 0 → 0 |
| 20 × blur | 58,027 | 0 | 12 → 0 |
| Tangent argument, (20 × blur) × 1.58 | 95,226 | 80,464 | 12 → 12 |
| Tangent result | 94,887 | 80,056 | 12 → 12 |
| Linear factor, 1 − 0.05 × blur | 0 | 0 | 0 → 0 |
| Tangent factor, 1 − 0.08 × abs(tan(argument)) | 92,961 | 78,159 | 12 → 12 |
| Modulated luminance | 91,910 | 78,139 | 12 → 12 |
| Final RGBA8 warp output | 12 | 8 | 12 → 8 |

ProjectM's first product equals float32(20 × captured blur) at every texel. Its completed argument equals float32(captured first product × float32(1.58)) everywhere. On WebGPU the compiler could combine the constant blur decode scale with subsequent preset arithmetic. The correction bounds the normalized texture's decoded value by its two float32 endpoints. This preserves the observed first product throughout the frame. Identity ranges and constant decoded ranges keep their original expressions.

At raw coordinate (481, 57), the original native/browser first-product words were 3f6ee633/3f6ee632. Both now read 3f6ee633. The subsequent argument still reads 3fbcbafb in native GL and 3fbcbafa in WebGPU. Four of the twelve one-level output differences cleared at (117, 126), (529, 149), (110, 250) and (522, 273). [Original words and hashes](trace-web.json) · [Corrected words and hashes](trace-fixed.json)

The [independent gradient fixture](../../fixtures/blur-decode-precision.milk) amplifies the low bits of a product with decoded blur. Baseline frame-1 mean RGB error was 21.0734 levels, with 19.0625% outliers. [Baseline measurements](fixture-before.json) · [Corrected measurements](fixture-after.json)

## Independent input substitutions

The native frame contained 177 distinct decoded blur values. A diagnostic shader looked up the captured native float32 word for each blur value. Supplying the native first product reproduced the native argument after multiplying by 1.58. Supplying the native argument reproduced the tangent result, and supplying the native tangent reproduced its attenuation factor. Every substitution matched bit-for-bit at all 256,000 fragments. This isolates the next discrepancy to evaluation of the chained product in the live shader. [Substitution results](supplied.json)

## Ordinary playback

| Frame | Prior mean RGB error | Current | Prior outliers | Current |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.00024 | 0.00024 | 0.0000% | 0.0000% |
| 30 | 5.35538 | 5.30612 | 10.0711% | 10.0723% |
| 60 | 13.88206 | 13.76431 | 23.7695% | 23.3270% |
| 90 | 14.07174 | 13.25505 | 26.3359% | 25.8246% |
| 120 | 14.12871 | 13.45511 | 27.0980% | 26.1359% |

The descriptor comparison selected 24 originals. All 120 checkpoints were measured. The cohort contains 22 full matches and two divergences. [Selection](affected.json) · [Checkpoint transitions](checkpoint-summary.json) · [Cumulative ledger](corpus.json)

## Reproduction

Use the [frame-3 input and float-word capture procedure](../gentle-texels/RESULTS.md#reproducing-the-controlled-comparison) with the [paired GLSL/WGSL expressions](terms.json). Each scalar is returned as four little-endian bytes. Compare the two 640 × 400 warp textures in raw row order. The ordinary playback comparison uses the uninstrumented shaders.
