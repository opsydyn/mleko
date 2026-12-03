# Single-checkpoint misses against projectM

The two renderer fixes recovered **8 of the 32** single-checkpoint misses. All eight originals that previously missed frame 1 now meet the image criteria at frames 1, 30, 60, 90 and 120. The other 24 retain their single later failure. Across the full collection, **274 match all five checkpoints, 137 render with differences and 141 fail import**. [All 32 outcomes](selected32.json) · [Updated ledger for 552 originals](corpus.json)

Every one of the 411 importable originals ran on hardware Chrome against seeded native projectM on the M4 Pro. The combined build passed 1,676 of 2,055 checkpoint comparisons, gaining 15 and losing zero. All 265 previous five-checkpoint matches held. The raw image comparisons use the existing RGB, changed-pixel and foreground thresholds. Type checking, lint, formatting, dead-code checks, 411 unit tests and 75 hardware regression tests passed. *tiling the tube* retained zero pixels above 16 RGB levels at frames 39, 60 and 120. [Check results](checks.json) · [Protected frames](protected-frames.json)

The broader replay also recovered *Unchained - Ribald Ballad*.

## What changed in the renderer

Six originals lost visible color on the frame that first allocated blur targets. In four, history at presentation was byte-identical in RGBA. The other two had a mean history RGB error of 0.00003125 levels. Widmo nevertheless produced visibly different composites. A constant warp separated the main texture from blur. On frame 1 projectM's plain main, blur and clamp-main reads produced RGB (64, 128, 191). Widmo produced (0, 128, 0). On frame 30 both produced (64, 128, 191). The composite now samples the warped image during allocation. The overlay visibility and warp sampling paths retain their existing allocation behavior. The isolated composite change recovered all six originals and four additional checkpoints across 128 replays, with zero checkpoint losses. [Control preset](../../fixtures/composite-blur-allocation.milk) · [Intermediate replay](composite-only.json)

Two other originals drive their borders through the center on frame 1. *triptrap* evaluated an outer size of 1.949 and an inner size of 0.100. *Psychodelic Highway* evaluated an inner size of 2.953. The native reference draws four rotated triangle fans per border. Crossing zero folds the triangles across one another, and repeated fragments blend with results already stored in RGBA8. The previous fullscreen fragment shader selected one border at each pixel. In the half-alpha fixture it produced 128 red at the center where projectM produced 239. The renderer now emits the two triangles of each fan in native order, after drawing the darkened center. The hardware regression checks four points with distinct layer coverage. [Border control](../../fixtures/folded-borders.milk) · [Rendering decision](../../../docs/adr/0003-programmable-milk.md#composite-sampling-and-folded-borders)

## What the traces establish

The baseline checkout reproduced all 32 original misses and the other 128 passing checkpoints on Apple M4 Pro. The reference was seeded projectM 4.1.3. Both engines ran at 640 × 400 on the same synthetic stereo signal and clock. Native stage readbacks preserved the uninstrumented displayed image byte for byte at every failing checkpoint. The 64 independent Chrome trace checks reproduced the first unequal feedback digest and the checkpoint-stage measurements for each original. Custom shapes and waves are measured per slot. The built-in waveform and the final darken-center/border group are each measured together. A stage can contain multiple GPU draws. [Source hashes, startup digests and RGBA comparisons](stages.json)

All 24 later misses already had unequal incoming feedback on the failing frame. Starting from reset, their first unequal feedback stage was a waveform in ten, warp in six, motion vectors in four and a custom shape in four. *witchcraft* first differed on frame 25 in custom wave 2. *Planetary Alignment Acid Burn* first differed on frame 46 in custom wave 0. In each original, a verification-only WebGPU copy replaced that single stage once with the native attachment. Readback verified the injected RGBA bytes by SHA-256. All 24 still missed their checkpoint. Twenty-two had identical displayed-image metrics after the intervention. A first unequal byte alone gives insufficient evidence to change a rasterizer. [Single-draw interventions](substitutions.json)

A second experiment substituted one attachment on the failing frame in the corrected build. All 24 untouched controls reproduced the miss. Supplying native incoming history before motion made 20 pass. Supplying native warped history before blur and overlays made 21 pass. Supplying native history immediately before composite made 20 pass. Each comparison held the other textures at their normal values, including prior blur and motion UV state. Rebuilding the playback probes from the saved patches and running the 184 checks again reproduced every intervention metric. These interventions identify where a correction can recover a checkpoint. Only ordinary playback counts toward the compatibility ledger. [96 paired measurements](checkpoint-controls.json)

For the four Goody originals (*Aurora Totalis*, *Need*, *Desire remix* and *Transcendance remix*), replacing just incoming history at frame 120 reduced mean RGB error from 6.09–26.90 levels to 0.002–0.051. All four then passed. The next experiment should run these four with native incoming history at successive frames, locate the first step whose output grows substantially apart on equal input, and replay that draw before changing feedback math.

## Reference limits

These measurements cover one device, resolution, input and seeded reference revision. Native projectM reported GL 0x0500 at initialization and before readback, and logged zero substitution for unloadable texture units in some originals. Ordinary and instrumented native images agreed for every selected failing checkpoint. The corpus ledger records the colors produced by that reference run.

## Reproduce

Use the pinned projectM build, source collection and synthetic input from the [collection instructions](../RESULTS.md). For a production qualification, use a new output directory. The comparator collects every checkpoint before returning a nonzero status for remaining visual differences.

```sh
base=verification/classic/shader-inputs/corpus.json
python3 verification/native/batch.py "$presets" "$reference" "$newOutput" --baseline "$base" --full
python3 verification/native/closeout.py "$base" "$newOutput"
bun run typecheck
bun run lint
bun run format
bun run dead-code
bun run test
bun run gpu
```

For the historical probes, save the absolute path to this evidence directory as `ev`. Use disposable source trees. In the native tree, apply `verification/native/instrument.py` from baseline `3a52305`, then apply [native.patch](native.patch) before compiling and linking the normal reference runner. The patch reads the history attachment even when native blur allocation has redirected the draw framebuffer. The raw native manifest must refer to the same original files and the uninstrumented PPMs produced by the baseline batch. The following command prepares the 32 jobs and checks source and image identity.

```sh
python3 "$ev/trace.py" "$nativeManifest" "$tracedReference" "$textures" "$newTraceDirectory"
export WIDMO_TRACE_JOBS="$newTraceDirectory/jobs.json"
```

In a disposable Widmo checkout at `3a52305`, apply the [stage probe](browser.patch) and copy [trace.spec.js](trace.spec.js) into `apps/playground/browser/`. Build and run the two trace checks per original. Then apply the [substitution probe](substitute.patch), copy [substitute.spec.js](substitute.spec.js) alongside the first test, rebuild and run the startup interventions.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts trace.spec.js
# After applying the substitution probe
bun run build
bunx playwright test -c apps/playground/playwright.config.ts substitute.spec.js
```

For the failing-frame interventions, replace only `packages/widmo/src/legacy-gpu.ts` in the instrumented browser checkout with the corrected version from this report. Rebuild and set `WIDMO_CHECKPOINT_CONTROLS=1` for the substitution test. The four runs write control, previous, warp and precomp metrics to each job directory. The instrumentation and GPU readbacks run exclusively in the verification checkout.
