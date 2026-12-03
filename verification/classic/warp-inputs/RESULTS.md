# Warp coordinates and texture samples

The production fix recovered **7 of the 22 originals at all five checkpoints**. The full hardware replay gained 25 passing checkpoints and lost zero. Across the 552 pinned originals, **313 match, 98 render with differences and 141 fail import**. [Corpus ledger](corpus.json)

## Ordinary playback

All 411 importable originals ran on hardware Chrome against projectM 4.1.3 at frames 1, 30, 60, 90 and 120. Of 2,055 checkpoint comparisons, 1,775 passed the existing thresholds. All 306 previous five-checkpoint matches held. The seven gains were exactly the seven originals whose controlled warp draw recovered. The other 15 in the cohort kept their prior passing frames. The 98 comparator failures each have five completed measurements. There were zero skipped comparisons or infrastructure failures. [22-original replay](cohort.json) · [Checkpoint totals](checkpoint-summary.json)

Type checking, lint, formatting, dead-code analysis, the production build, 412 unit tests and 79 ordinary hardware browser tests passed. A second native capture reproduced the mesh, UVs, bound texture, plain sample and original warp bytes for every original. projectM’s native harness logged GL 500 during setup/readback; the captured display still matched all 110 reference PNGs exactly. These measurements apply to this capture configuration.

## Controlled draws

The prior draw census identified 22 originals whose post-motion attachment passed the RGB tolerance and whose next warp draw exceeded it with identical incoming history. For each, we repeated the census observation at its recorded frame. All 22 reproduced the earlier warp mean absolute RGB error, outlier count and unequal-alpha count exactly. The seed, manual clock, synthetic audio, 640 × 400 framebuffer and Apple M4 Pro were held fixed. [Per-original observations](controls.json) · [Selection and draw order](../draw-census/RESULTS.md)

| Intervention at the selected frame | Observation |
| --- | --- |
| Bind the same post-motion RGBA8 texture and supply projectM’s vertex coordinates to both plain linear samplers | Across all 22 images, the largest RGB channel difference was 1/255. No pixel exceeded 16/255. |
| Bind that texture and let each renderer generate its own coordinates | Seven originals had a shared EEL state error. Correcting it brought the maximum coordinate distance below 0.0004 texels across their 825 vertices. |
| Replay each original warp shader with identical incoming history, using its own coordinates | The seven corrected draws went from 19,132–168,267 RGB outliers to zero each. The other 15 retained their prior measurements. |
| Feed the actual original shaders the same post-motion texture, then substitute projectM coordinates | Nine of the remaining 15 cleared the warp RGB gate. Six remained outside it. |

A hardware OpenGL transform-feedback capture reads the production vertex shader’s four-component texture varying. We compare the first two components against the WebGPU vertex function before rasterization. For the plain-sample control we draw the same grid and triangle order through each graphics API using the captured unit-zero texture, the preset’s repeat or clamp setting and unity gain. Each capture is checked against the post-motion bytes. A separate comparison uses the original full warp shader with history injected before motion, and a final comparison injects after motion, with or without native coordinates. All 110 native display checkpoints were compared pixel for pixel with the reference PNGs to check instrumentation transparency.

## First shared cause

Widmo copied every frame register into the pixel evaluator after running frame code. In projectM the evaluators have independent user variables. The pixel context receives clock, audio and viewport values before frame equations run, then the resulting Q bank. Geometric parameters reload at each vertex. The two Songflowers, both Fvese Rebirth originals, Fvese Zoom Effects (Remix 3), Redi Jedi’s portabello mushrooms and Shreyas’ Carnival all responded to this correction.

The regression deliberately reuses names, changes frame time and zoom, transfers q1 and accumulates a pixel variable across vertices and frames. On frame 2, projectM produced dx of 0.826 and 1.65 at the first and last vertices, with dy of 0.05 at both. The old evaluator produced dx of 100.001 and dy of 50 at the first vertex. The test also repeats playback after reset. [Regression fixture](../../fixtures/warp-register-scopes.milk) · [Evaluator decision](../../../docs/adr/0003-programmable-milk.md#per-pixel-equation-state)

## Remaining evidence

Of the nine draws brought inside tolerance by substituting native coordinates, seven had zero outliers after substitution. The two Flexi shaders retained 371 and 1,221 outliers. The other six draws still failed after substitution: both Goody Vertigos, three ORB presets and shifter’s liquid circuitry. This localizes the next investigation to coordinate generation for nine originals. The six require another original-shader input or operation to explain their differences. Measurements cover one selected draw per original and the configured machine, seed and resolution. Whole-preset qualification uses ordinary playback.

## Reproduce

Use the [collection reference instructions](../RESULTS.md#reproduce-the-collection-run-on-macos), the pinned original pack and a five-checkpoint native manifest. Apply the collection’s seeded instrumentation, then [the draw attachments](../one-checkpoint/native.patch) and [the warp capture](native.patch) in a disposable projectM source tree. Rebuild the native reference. From Widmo’s root:

```sh
node verification/classic/warp-inputs/capture.mjs "$MANIFEST" "$NATIVE_REFERENCE" "$WARP_STUDY"
```

Use separate disposable Widmo checkouts for baseline 252aaa5 and the corrected revision. Copy the two saved spec files into each checkout’s apps/playground/browser directory. Apply [the draw instrumentation](../draw-census/browser.patch) in both. For the post-motion and coordinate substitution runs, also apply [the optional UV instrumentation](native-uv.patch) on the corrected checkout and rebuild. Set WARP_STUDY to the absolute capture directory. Use the matching WARP_RESULT and WARP_MATCHED labels on each revision:

```sh
bun run build
WARP_RESULT=before bunx playwright test -c apps/playground/playwright.config.ts warp-control.spec.js
WARP_MATCHED=matched-before bunx playwright test -c apps/playground/playwright.config.ts warp-matched.spec.js
# On the corrected checkout, repeat with "after" and "matched-after".
# With the optional patch applied:
WARP_POST_MOTION=1 WARP_MATCHED=input-own bunx playwright test -c apps/playground/playwright.config.ts warp-matched.spec.js
WARP_POST_MOTION=1 WARP_UV=1 WARP_MATCHED=input-native bunx playwright test -c apps/playground/playwright.config.ts warp-matched.spec.js
```

Use an uninstrumented build for the ordinary replay. The existing corpus comparator checks frames 1, 30, 60, 90 and 120. It checks the RGB error as well as feature-mask precision and recall.
