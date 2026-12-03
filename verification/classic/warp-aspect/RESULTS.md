# Frame and pixel viewport aspect in the warp mesh

| Work receipt | Outcome |
| --- | --- |
| Result | complete |
| Claim | Correcting the frame aspect registers recovered two controlled warp draws and seven five-checkpoint matches across the affected originals. |
| Evidence | Native mesh fixture, nine fixed-texture comparisons, 28 ordinary hardware replays and the updated [552-original ledger](corpus.json). |
| Remaining uncertainty | Seven of the nine selected meshes still diverge. Operation fatcap II still misses its final playback checkpoint. |
| Next | Trace the frame Q values driving the remaining rotation and translation differences. |

## First shared coordinate error

In both *operation fatcap II* and *predator-prey-spirals [stahlregens gelatine finish]*, frame equation 46 copies `aspecty` to `q2`. The second pixel equation scales the vertical displacement from center by that Q value. At 640 × 400, Widmo gave frame equations 0.625. projectM gave them 1.600000023841858. Pixel equations in both renderers correctly received 0.625. The frame and pixel inputs come from different members of projectM 4.1.3’s render context: `PerFrameContext::LoadStateVariables` uses the inverse aspect and `PerPixelContext::LoadStateReadOnlyVariables` uses the direct aspect.

The [fixture](../../fixtures/warp-aspect-contexts.milk) routes both frame aspects through q1 and q2 into the mesh center and both pixel aspects into the translation. All 825 projectM vertices returned (1, 1.600000023841858, 1, 0.625). The regression failed with the previous evaluator. It now checks the landscape, portrait and square cases; landscape was also measured directly on native hardware.

## Fixed-texture evidence

The input was the captured post-motion RGBA8 texture for each of the nine draws identified in the [preceding batch](../warp-inputs/RESULTS.md). The probe checks the texture bytes it actually injected and compares the results against projectM on the Apple M4 Pro. Each texture’s SHA-256, selected frame, coordinate distance and actual warp measurements are retained. A plain linear sample with native coordinates agreed within one channel level for all nine. [GPU controls](controls.json)

| Original at frame 30 | Maximum UV error in texels, before → after | Pixels over 16/255 in the original warp, before → after |
| --- | ---: | ---: |
| Flexi + fiShbRaiN – operation fatcap II | 80.02945 → 0.00008426 | 20,501 → 0 |
| Flexi – predator-prey-spirals [stahlregens gelatine finish] | 80.02945 → 0.00008426 | 23,103 → 0 |

The seven other draws retained their measured coordinate and warp errors. Supplying their native coordinates to the corrected renderer still cleared all seven controlled draws with zero RGB outliers. Comparing the evaluated transforms at every vertex found the following upstream differences. The table lists packed transform components whose maximum absolute error exceeded 0.00001; rotation is compared as the sine and cosine consumed by the vertex shader. [Per-original maxima](mesh-fields.json)

| Original | Differing transform components |
| --- | --- |
| PieturP – IT_MIGHT_BE_EVIL_phat_remix | Rotation |
| Rovastar & Aderrasi – Airs Of Change | Rotation and X/Y translation |
| Rovastar – Destiny Star (Starbrust Mix) | Rotation |
| Rovastar – Torrid Tales | Rotation and X/Y translation |
| Rovastar – VooV’s Light Pattern | Rotation |
| Rovastar – VooV’s Movement (After Dark Mix) | X/Y translation |
| Rozzor & Esotic – Pixie Party Light (With Liquid Refreshment Mix) | X center |

## Ordinary playback

The cohort contained all nine target originals plus every other importable original referencing either aspect register, 28 distinct files. All 140 comparisons completed in hardware Chrome at frames 1, 30, 60, 90 and 120. Passing checkpoints rose from 75 to 104. Seven originals gained a full match, and no checkpoint lost its pass. The stahlregens gelatine finish passed all five. Operation fatcap II now passes four; at frame 120 its RGB mean absolute error is 1.233, but 5.69% of pixels exceed 16/255 against a 3% allowance. [All 28 outcomes](cohort.json) · [Checkpoint summary](checkpoint-summary.json)

Across the pinned pack, 320 originals now match, 91 diverge and 141 fail import. The ledger carries forward observations outside the 28-original cohort. This run used the existing seed, synthetic stereo fixture, 640 × 400 render size and RGB-mask thresholds.

Type checking, lint, formatting, dead-code analysis, the production build, 413 unit tests and 79 ordinary hardware browser tests passed. All nine fixed-texture tests completed in each of the three diagnostic modes.

## Reproduction

Start with the SHA-verified native captures and browser instrumentation from the [warp-input instructions](../warp-inputs/RESULTS.md#reproduce). Select the nine source hashes in controls.json from jobs.json; keep each corresponding native capture directory. Compare baseline 3b779e3 and the corrected revision with the same inputs.

```sh
bun verification/classic/warp-aspect/mesh.ts "$WARP_STUDY"
WARP_RESULT=controls bunx playwright test -c apps/playground/playwright.config.ts warp-control.spec.js
WARP_POST_MOTION=1 WARP_MATCHED=input-own bunx playwright test -c apps/playground/playwright.config.ts warp-matched.spec.js
WARP_POST_MOTION=1 WARP_UV=1 WARP_MATCHED=input-native bunx playwright test -c apps/playground/playwright.config.ts warp-matched.spec.js
```

For the independent fixture, run the native warp capture with ORB_FRAME=1, WIDMO_WARP_CONTROL=1 and the new fixture. Read float lanes 8–11 of each 14-float mesh vertex. For ordinary playback, build the uninstrumented checkout, select the corpus manifest rows named in cohort.json, and run the existing programmable.spec.ts native comparator with WIDMO_RGB_MASK=1. Recommendation: merge.
