# First differing draws in 106 originals

| Work receipt | Outcome |
| --- | --- |
| Result | complete |
| Claim | Custom shapes were the first differing draw family in 29 originals. A controlled intervention located the first difference in the outline for 16 and in the fill for 13. |
| Evidence | 106 native/WebGPU traces, 106 equal-history controls, 29 outline suppression experiments, an isolated rotated outline and two five-checkpoint replays of 197 originals. |
| Remaining uncertainty | Results cover seeded projectM 4.1.3 and hardware Chrome on Apple M4 Pro at 640 × 400. Several draw families contain multiple GPU submissions. |
| Next | Isolate warp inputs in the 22 originals whose warp crossed the image-error budget on identical incoming history and whose displayed checkpoint still failed. |

## Census

Each original started from reset with fixed synthetic stereo. We compared the first unequal RGBA attachment in execution order on every frame through onset, then compared the displayed RGB if all feedback attachments agreed. The first unequal byte occurred on frame 1 in 67 originals. Each ordinary instrumented run also reproduced the complete metrics of its first failing standard checkpoint. The displayed native checkpoint from the attachment probe matched its ordinary native reference pixel for pixel. As in the preceding batch, the native runner reported GL 0x0500 during initialization and before readback. [All 106 observations, hashes and per-stage errors](draws.json)

| First differing draw family | Originals | Trace granularity |
| --- | ---: | --- |
| Custom shape | 29 | Slots 0–3 contributed 14, 7, 5 and 3. Separate suppression isolated fill from outline. |
| Composite | 25 | First unequal presentation after identical measured history. Includes legacy and programmable composites. |
| Warp | 20 | Warped history attachment. |
| Custom wave | 14 | Slots 0–3 contributed 9, 3, 1 and 1. |
| Built-in waveform | 10 | Entire waveform, including repeated thick and dot draws. |
| Motion vectors | 6 | History after all rows of vectors. |
| Darkened center and borders | 2 | Combined attachment after these draws. |

Motion-map and blur textures can affect later draws. An exact first difference locates the first observed output divergence and can be a single alpha increment. A second control replaced the incoming history **only on the failing checkpoint**, confirmed all 256,000 input texels matched in RGBA and reran the remaining stages. This recovered 57 displayed checkpoints. Of the other 49, 22 first exceeded the RGB error or changed-pixel budget at warp, nine at a custom shape, two at a custom wave and two at motion vectors. Fourteen exceeded neither attachment budget before presentation and still missed a display criterion. The foreground precision and recall gates apply at presentation. All corpus statuses use ordinary playback.

## Custom shapes

On the original preset bytes, we suppressed only the selected slot’s outline draws on the onset frame in both renderers. The incoming native and browser shape attachments were byte-identical. In 16 cases the resulting fills matched exactly. In the remaining 13 the fill itself differed. The experiment retained native shape equations, instances, blending and the incoming background. [Native draw switch](mute-outline.patch) · [Browser instrumentation](browser.patch)

An authored four-sided tilted outline isolated raster coverage over black with transparent fill. Native distributes coverage between the two neighbors along the minor screen axis. Widmo previously extruded perpendicular to the line and measured Euclidean distance from it. The corrected shader extrudes along the minor axis and evaluates the line equation at the fragment center in those units. Its flat coefficients retain subpixel precision for horizontal and vertical edges.

| Isolated original-size fixture | Previous | Corrected |
| --- | ---: | ---: |
| Sum of absolute red-channel error | 3,452 | 58 |
| Largest red-channel error | 9 | 1 |
| Red at (288, 135), native 9 | 17 | 9 |
| Red at (341, 152), native 13 | 21 | 13 |
| Red at (326, 256), native 7 | 16 | 8 |
| Red at (263, 206), native 7 | 16 | 8 |

[Fixture](../../fixtures/rotated-outline-coverage.milk) · [Native image](rotated-native.png) · [Previous renderer](rotated-before.png) · [Corrected renderer](rotated-after.png)

At the 29 actual onset draws, 14 improved in mean RGB error and one further original improved in alpha only. Fourteen retained their measured error, including all 13 fill-first cases. Across the 29 attachments, the number of pixels over 16 RGB levels fell from 1,218 to 308. The summed absolute RGB error fell from 121,138 to 32,236. The outline fix left a measurable difference on the onset draw of *Stained Glass Majesty*. These counts include residual differences within otherwise improved draws.

## Ordinary replay

The source scan verified the 552 pinned originals. Comparing generated stage code across all 411 imports selected 197 originals affected by the shared outline shader. Each ran from reset through frames 1, 30, 60, 90 and 120. The production comparator and a separate manual-clock replay returned identical metrics at all 985 checkpoints. Of these, 783 passed. The batch gained three passing checkpoints and lost zero. Across the affected cohort, 131 now pass all five and 66 retain a divergence. *Mstress – Acoustic Nerve Impulses* recovered frame 120 and now passes all five. *Goody – LSD Zoomtunnel* recovered frame 30 and *Sunflower Passion (Simple Mix), werid_angle_mix* recovered frame 60. Both still miss other checkpoints. The other 214 imports carry their earlier measurements forward. [Cohort outcomes](cohort.json) · [Corpus ledger](corpus.json)

The protected frames 39, 60 and 120 of *tiling the tube* retained their exact prior comparison metrics and zero pixels over 16. Type checking, lint, formatting, dead-code analysis, the build, 411 unit tests and 79 ordinary hardware browser tests passed. [Protected frames](protected.json)

## Reproduction

Use the [collection reference build and pinned pack](../RESULTS.md#reproduce-the-collection-run-on-macos). For the native trace, apply the ordinary seeded instrumentation, the [native attachment and digest patch](../one-checkpoint/native.patch) and this batch’s [outline-suppression patch](mute-outline.patch) from the projectM source root. Set WIDMO_TEXTURE_DIR to the Widmo assets directory. Use a temporary output location with sufficient space for per-frame native PPMs.

Use a disposable Widmo checkout at b07ae69 for the baseline. Apply browser.patch at the repo root and copy probe.spec.js to apps/playground/browser/. Set DRAW_OBSERVATIONS to draws.json, DRAW_MANIFEST to the corpus manifest containing source hashes, filenames and native PNG directories, DRAW_REFERENCE to the instrumented native executable, and DRAW_ORIGIN to the Playwright preview origin. The probe recomputes comparisons from fresh pixels and checks them against the recorded observations. For the corrected pass, use the same instrumentation with the corrected production outline shader.

```sh
bun run build
DRAW_MODE=census bunx playwright test -c apps/playground/playwright.config.ts probe.spec.js
DRAW_MODE=fill bunx playwright test -c apps/playground/playwright.config.ts probe.spec.js
DRAW_MODE=before bunx playwright test -c apps/playground/playwright.config.ts probe.spec.js
# Rebuild with the corrected outline shader before running this mode.
DRAW_MODE=after bunx playwright test -c apps/playground/playwright.config.ts probe.spec.js
```

The observables for census, fill-only, prior and corrected slot measurements were independently reproduced with the retained probe on *Songflower (Hybrid Plant)* and *Sunflower Passion*. For ordinary qualification use the uninstrumented renderer, existing RGB comparator, five standard checkpoints and [affected filenames](cohort.json). The production regression checks the four native fixture pixels through the preset upload path.
