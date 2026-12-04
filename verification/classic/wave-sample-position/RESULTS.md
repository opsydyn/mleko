# Custom waveform sample positions

At frame 120, projectM passes a float32 sample position into each custom waveform’s double-precision equation evaluator. It rounds the reciprocal of the last sample index, then rounds the product of that reciprocal and the current index. Widmo previously divided the two indices in double precision.

In a native eight-point fixture, index 3 evaluated to 0.42857146263122559. The equation `above(sample,0.42857144)` returned 1. With double division it returned 0. Simply rounding the quotient also returns 0. The regression reads the resulting vertex positions through the production preset evaluator. It failed before the change and passed after it. [Eight-point preset](eight-points.milk) · [Native equation outputs](native-eight.json)

## Locating the failure

Thirteen originals each missed one of the five standard checkpoints on the prior renderer. A fresh ordinary replay reproduced all 65 prior checkpoint measurements. Starting from reset, the first unequal draw was a custom waveform in three originals, a built-in waveform in three, the composite in three, a custom shape in two, motion vectors in one and warp in one. A byte difference at startup alone gives insufficient evidence of a later visible error.

At the failing checkpoint, replacing incoming feedback with projectM’s RGBA attachment made 12 of the 13 displays pass. The exception was *chasers 18 hallway*. On equal history its frame-120 RGB outliers increased from 1,318 pixels after custom wave 0 to 44,356 after custom wave 3. With native sample positions, only 50 pixels exceeded tolerance after wave 3. Slot 3 divides a sample-dependent phase by q2, which had fallen to 7.5440175730902253e-10 by this frame. This magnifies small changes in the sample coordinate. [All 13 draw traces and controls](before.json) · [Corrected controls](after.json) · [Native slot-3 register trace](native-hallway.json)

| Original | Frame-120 mean RGB error before → after | Pixels outside tolerance before → after |
| --- | ---: | ---: |
| chasers 18 hallway | 12.986 → 0.099 | 31.169% → 0.096% |
| chasers 19 Portal | 1.194 → 0.011 | 4.377% → 0.011% |

A separate candidate retained filtered PCM samples beyond the 480-sample input between built-in waveform draws. It lowered mean RGB error at ten checkpoints, increased it at one and recovered zero originals. That candidate remains experimental. [Five-checkpoint replay for all 13 originals](wave-tail.json)

## Production qualification

The replay covered all 13 original misses and every one of the 125 imports whose enabled per-point programs reference `sample`. The broader selection totaled 209 originals and 1,045 completed comparisons. Four originals gained a five-checkpoint match: both *chasers*, *Pineal Massage [5 minute composite quickshot]* and *Solar Radiation*. Twelve checkpoints gained a pass. Zero lost a pass. Among the original 13, 54 of 65 checkpoints now pass. The other 276 graph imports retain their prior measurements.

Across the pinned collection, 397 originals pass all five checkpoints, 88 render with measured differences, and 67 fail import. Twelve originals now have one failing checkpoint. These measurements use one Apple M4 Pro and one input sequence. The native harness emitted its existing GL 0x0500 initialization/readback diagnostics and zero-substitution messages on some texture bindings. The ordinary hardware suite passed all 89 tests. All 425 unit tests, type checking, linting, formatting, dead-code analysis and the production build passed. [Corpus ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Qualification cohort](affected.json)

Frame 120 for *chasers 18 hallway*: [prior Widmo](hallway-prior.png) · [corrected Widmo](hallway-widmo.png) · [native projectM](hallway-projectm.png).

## Reproduction

Start from the [pinned corpus and projectM setup](../RESULTS.md#reproduce-the-collection-run-on-macos). The production batch uses 640 × 400, the deterministic stereo fixture, hardware Chrome and frames 1, 30, 60, 90 and 120. The cohort includes the original 13 plus graph imports whose source contains a numbered custom-wave point equation and the word `sample`. SHA-256 pins each input. The batch exits nonzero when any visual mismatch remains. Its ledger records every completed checkpoint.

For ordinary replay, set `pack`, `reference` and `output` to the corpus, native executable and a fresh output directory, then run from the Widmo root.

```sh
study=verification/classic/wave-sample-position
prior=verification/classic/noise-mq/motion-edge-sweep/corpus.json
selector=$(python3 -c 'import json,re,sys; print("^(?:"+"|".join(map(re.escape,json.load(open(sys.argv[1]))))+")$")' "$study/affected.json")
python3 verification/native/batch.py "$pack" "$reference" "$output" --baseline "$prior" --select "$selector"
python3 verification/native/closeout.py "$prior" "$output"
```

For stage readbacks, use a disposable checkout at 863963e for the baseline, or the corresponding corrected build. Follow the [draw-census instructions](../draw-census/RESULTS.md) to build the seeded reference with attachment digests and apply the browser instrumentation. Copy [the probe template](probe.spec.js.in) to `apps/playground/browser/probe.spec.js`. Provide DRAW_OBSERVATIONS as the absolute path to before.json or after.json for the corresponding build. Set DRAW_MANIFEST to the native batch manifest, DRAW_REFERENCE to the instrumented executable, WIDMO_TEXTURE_DIR to the Widmo assets, DRAW_ORIGIN to the preview origin and REPORTS to an empty output directory. Build, then run the probe with the playground Playwright config. Native signal capture requires a writable WIDMO_TRACE path. The optional [native equation trace](native.patch) prints sample index 3 when WIDMO_SAMPLE_TRACE is set.
