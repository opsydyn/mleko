# Feedback growth on matched inputs

Nine more originals match projectM at all five standard checkpoints. Five belong to the 20 selected for feedback tracing, including all four Goody targets and *martin – first try*. The affected shader also occurs in *Blame Hoffman*, two *Machine Code* mixes and *Rainbow Obscura*. Across the 552 pinned originals, 283 match, 128 render with differences and 141 fail import. [Per-original ledger](corpus.json) · [28 replay outcomes](cohort.json)

## Where the error enters

We advanced each selected original from reset through its failing checkpoint in two independent hardware Chrome sessions. One used ordinary feedback. The other received projectM's incoming RGBA history before motion on every frame. Readback checked all 256,000 texels for equality after each substitution. Audio, EEL state, motion UVs and blur textures advanced in the browser in both sessions. All 20 ordinary runs reproduced the earlier failing checkpoint metrics. The pairs cover 2,010 logical frames and were repeated after the fix. [Per-frame traces and field definitions](#retained-evidence)

On frame 79, the synthetic input falls to silence halfway through the stereo block. In the three *Need* variants, mean RGB error after the matched-input warp was at most 0.0023 levels. After the overlays it reached 0.320–0.336. The presets use the built-in derivative waveform. An isolated *Need* control retained the original equations and audio, set warp RGB to black and presented the main texture directly. At frame 79 its right-hand waveform tail approached an integer framebuffer row. Native vertices at x ≈ 360 and x ≈ 372 had signed offsets of −0.002077 and −0.001514 pixels from that boundary, respectively. Native coverage changed row between them. The corrected isolated frame had 12 differing red samples out of 256,000. Frames 80–85, 90 and 120 agreed exactly in red. [Isolated-frame measurements](isolated-wave.json)

*Aurora Totalis* also had a motion-vector discrepancy on matched history starting at frame 2. Its default waveform uses mode-4 dots. The dot correction alone recovered the displayed checkpoint. Residual motion error still measures 0.0351 RGB levels after the warp at frame 120. This is a five-checkpoint visual match on the measured device.

| Goody original | Ordinary frame-120 mean RGB error before | After |
| --- | ---: | ---: |
| Aurora Totalis | 26.89794 | 0.05821 |
| Need – Desire remix | 15.86274 | 0.03376 |
| Need – Transcendance remix | 6.09373 | 0.00375 |
| Need | 9.39633 | 0.05208 |

All four corrected frame-120 images have zero pixels differing by more than 16 in any RGB channel. The protected comparison uses the published mean, changed-pixel and foreground thresholds.

## Native row control

The [fixture](../../fixtures/flat-derivative-wave.milk) draws a flat quarter-alpha red waveform over black. Its frame equation advances the waveform vertically by 0.0001 framebuffer pixels per frame at 640 × 400. For lines and dots, the first native row transition occurs between frames 41 and 42, at displacements of −0.0020 and −0.0019 pixels. The shader resolves a vertex within half a 1/256-pixel step of the boundary to the native row. The existing double-line waveform uses its previously qualified rule. The production regression samples five frames on both sides of the transition. [Native center-column intensities](native-rows.json)

Applying the double-line rule to mode-4 lines passed the exact-center control but lost frame 90 of *Need*. Biasing only an exact integer row left 820 differing red samples in the isolated frame-79 waveform. The half-step correction passed the original replay with zero checkpoint losses.

## Scope and remaining work

All 552 originals were rescanned. Comparing emitted stage code before and after identified 13 affected imports. Their union with the 20 trace subjects is 28 originals. Hardware Chrome replayed all 140 checkpoints against the pinned native captures on Apple M4 Pro. Of these, 120 passed, gaining 13 with zero losses. The other 383 imported originals retain their prior measurements. All 274 existing five-checkpoint matches remain in the combined ledger. The production build, strict type checks, lint, formatting, dead-code analysis, 411 unit tests and 77 hardware tests passed. The hardware suite and the original replay recorded zero skips or retries. [Verification record](checks.json) [Affected sources](affected.json) · [Checkpoint changes](checkpoint-summary.json)

Fifteen trace subjects still miss a checkpoint. Among them, *crystal glasses*, *In Memory Of Peg*, *Picture Of Poison* and *Quine* each exceed one mean RGB level at the motion-vector draw in at least one equal-history frame. The next controlled batch can hold the vector endpoints, incoming pixels and blend factors fixed to distinguish motion-map sampling from line coverage. [All 20 per-stage summaries](summary.json)

## Retained evidence

The compressed JSON Lines files each contain one record per original, with ordinary and matched-history series indexed from frame 1. Each stage stores the sum of absolute RGB errors, count of pixels over 16, peak channel error, number of unequal alpha values and count of unequal RGB pixels. Divide the sum by 768,000 for mean RGB error. The stages are incoming history, motion when present, warped history and history before composite. Each record also contains the final displayed-image metrics, with the full foreground comparison. Only ordinary playback contributes to corpus status. [Baseline](before.jsonl.gz) · [Corrected](after.jsonl.gz)

## Reproduction

Use the pinned original pack and projectM 4.1.3 reference from the [collection instructions](../RESULTS.md). For the series runner, apply the ordinary native instrumentation, the [history attachment probe](../one-checkpoint/native.patch), and then [series.patch](series.patch) before compiling. In a disposable Mleko checkout at baseline `5968817`, apply [browser.patch](../one-checkpoint/browser.patch), [substitute.patch](../one-checkpoint/substitute.patch) and [readback.patch](readback.patch) in that order. Copy [growth.spec.js](growth.spec.js) to `apps/playground/browser/`. Retain the same instrumentation when repeating with the corrected waveform sources. The temporary native series requires about 480 MiB for the longest preset and is released after each comparison.

Set `MLEKO_CONTROLS` to the earlier [checkpoint controls](../one-checkpoint/checkpoint-controls.json), `MLEKO_TRACE_JOBS` to the uninstrumented native manifest with original filenames, hashes and reference directories, `MLEKO_REFERENCE` to the series executable, and `MLEKO_TEXTURE_DIR` to the Mleko assets directory. Set `MLEKO_PREVIEW` to the Playwright preview origin and `MLEKO_GROWTH_OUTPUT` to an existing empty scratch directory. For the corrected run, also set `MLEKO_EXPECTED_CORPUS` to this batch's corrected corpus. The probe checks the native PPM at the failing checkpoint against the uninstrumented reference and requires a hardware adapter.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts growth.spec.js
```

The ordinary production checks run through `bun run test`, `bun run gpu`, type checking, lint, formatting and dead-code analysis. The corpus gate uses the five standard checkpoints, a 640 × 400 viewport and fixed synthetic stereo. Other resolutions and devices have separate qualification needs.
