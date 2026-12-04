# Frame-3 feedback in gentle happiness

The warp wrote RGB (1, 1, 1) in projectM and (2, 2, 2) in Widmo at twelve raw texels. Both renders used the original preset, synthetic audio, native frame-3 history and native level-one blur at 640 × 400 on an Apple M4 Pro. Input readbacks matched byte for byte on every probe. [Texture hashes, witness coordinates and float32 words](measurements.json)

Across all 256,000 fragments, the three main channels, three decoded blur channels and interpolated radius matched projectM exactly. The interpolated vertical coordinate differed at 568 other fragments, with identical sampled RGB. At eight witnesses the first difference was in the RGB value named `crisp`. At the other four, `crisp` and its luminance were exact and the first observed difference was in the blur-modulated luminance. The luminance weights were held fixed.

For each channel, let `m` be the sampled value, `s` the squared radius and `F` a float32 rounding. With float32 constants, every measured native value equalled `F(F(m + .03) - F(.01 × s))`. Every measured browser value equalled `F(m + F(.03 - .01 × s))`, with the inner multiply and subtraction fused. The models disagreed at 78,189 texels per channel. Observing only the rounded RGB sum left 10,297 mismatches. Observing only the rounded scalar product left 78,901. Observing both matched all 256,000 native red-channel results. Production applies the two observations only when a three-component sum is followed by subtraction of a floating-point scalar product. Each helper inspects the result bits and maps negative zero to positive zero.

The independent [regression preset](../../fixtures/warp-color-rounding.milk) uses a coordinate gradient and amplifies the low-order bits. Its five native references exercise normal playback. At frame 1 the outlier fraction fell from 10.5875% to 0.4645%. [Before](fixture-before.json) · [After](fixture-after.json)

## Result on the original

The production shader now matches all three `crisp` channels and unmodulated luminance at every frame-3 texel. The blur-modulated red channel still differs at 91,910 fragments. All twelve original byte-level witnesses remain. The next discriminating probe is to hold crisp, luminance and blur fixed and compare the tangent argument, tangent result and the two attenuation factors independently.

| Ordinary frame | Mean RGB error before | After | Outliers before | After | Result |
| ---: | ---: | ---: | ---: | ---: | --- |
| 1 | 0.00024 | 0.00024 | 0% | 0% | Pass |
| 30 | 5.35538 | 5.35538 | 10.0711% | 10.0711% | Fail |
| 60 | 13.88187 | 13.88206 | 23.7695% | 23.7695% | Fail |
| 90 | 14.07181 | 14.07174 | 26.3359% | 26.3359% | Fail |
| 120 | 14.11285 | 14.12871 | 27.0164% | 27.0980% | Fail |

The descriptor comparison selected 15 originals. All 75 checkpoint classifications held, with 13 full matches and two divergences in this cohort. The cumulative result is 497 matches, 44 visual divergences and 11 import errors. The other originals retain their previous measurements. [Selected originals](affected.json) · [Cohort outcomes](cohort-outcomes.json) · [Ledger](corpus.json)

## Reproducing the controlled comparison

Use the [frame capture procedure](../gentle-feedback/RESULTS.md#reproduction) and its two native inputs for frame 3. For each [paired scalar expression](terms.json), replace the warp return with its IEEE-754 bits packed in little-endian RGBA8. In the native generated fragment shader guard the diagnostic with `(_c2).z == 2.` to preserve the first two feedback frames. In Chrome, upload the two native textures before the frame-3 warp, assert both readbacks match the originals and read `warpRaw` in raw texture row order. For ordinary controls use the original RGBA return. Compare the twelve coordinates listed in the measurements as well as whole-frame counts.
