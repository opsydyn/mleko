# Frame 60 of martin – tiling the tube

| Field | Finding |
| --- | --- |
| Result | complete |
| Claim | *martin - tiling the tube* passes all five projectM checkpoints and all 120 consecutive frames at 640 × 400 on Apple M4 Pro. |
| Evidence | At frame 60, correcting the EEL clock reduced pixels over the 16-level RGB threshold from 22,769 to 23 out of 256,000. The regression covers synthetic and audio playback timestamps. [Regression](../../../packages/mleko/src/legacy.test.ts) · [Native image](../shader-polar/tiling-native-60.png) · [Earlier Mleko image](../shader-polar/tiling-mleko-60.png) · [Corrected Mleko image](mleko-60.png) |
| Remaining uncertainty | The identical-input control exposes a small composite texture-seam difference. Other adapters and playback conditions were outside this measurement. |
| Next | Use a seam-crossing texture fixture to qualify the default composite sampler before changing shared addressing behavior. |

## Giving both composites the same input

On frame 60 we captured the native 640 × 400 pre-overlay warp texture and the 160 × 100 blur level 1. We uploaded the warp bytes directly as the main texture of each engine's composite stage. Mleko also received the native blur bytes. Native readback confirmed the warp upload and the unchanged blur. Browser readback verified every supplied RGBA byte. As a control, reinjecting the ordinary post-overlay texture into native projectM reproduced its original frame byte-for-byte. [Capture procedure and hashes](NATIVE.md)

| Frame-60 condition before the production fix | Mean RGB error in 8-bit levels | Pixels over 16 |
| --- | ---: | ---: |
| Original playback, no substitutions | 4.610194 | 8.89414% |
| Identical post-overlay main and current blur | 0.417790 | 0.53008% |
| Identical raw warp and current blur | 0.423077 | 0.52070% |
| Same raw inputs, native main-texture repeat addressing | 0.419816 | 0.51484% |
| Same raw inputs, native color register `q30` | 0.004164 | 0.00586% |
| Same raw inputs, native `q30` and repeat addressing | 0.000212 | 0% |

Each raw-warp comparison uses projectM's output from the same intervention. The interventions remove the overlay from both composite main inputs while preserving the native current blur. Two hardware runs reproduced all 12 conditions with identical measurements. Repeat addressing isolates a second, smaller difference at the texture seam. The production change in this batch addresses the earlier clock divergence. [All substitutions and intermediate measurements](frame-60-isolation.json)

## Where the clocks first diverge

The preset tests `above(time, t0 + .2)` when deciding whether to register a beat. On logical frame 11 the Mleko clock supplied exactly the JavaScript value for `0.2`. In projectM 4.1.3, `Renderer/RenderContext.hpp` stores time as a float and `MilkdropPreset/PerFrameContext.cpp` widens it to the evaluator's double precision. That supplied `0.20000000298023224` on frame 11. The strict comparison succeeds on that frame in projectM. Previous Mleko beat triggers occurred at frames 12, 25, 38 and 51. After rounding once at the EEL input boundary, the beat index and gate agree with the native trace on every frame. Both register beats at 11, 23, 35, 48, 61 and 73. [120-frame native trace](native-registers.csv)

The timing affects both warp zoom through `q1` and composite color through `q30`. At frame 60, Mleko previously supplied −0.264639884 for `q30`, against projectM's −0.190126766. The corrected GPU upload is −0.190126762. Replays below use each engine's own inputs throughout, with the standard synthetic stereo fixture and a 60 Hz logical clock.

| Frame | Mean RGB error before | After | Pixels over 16 before | After |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0.000020 | 0.000020 | 0% | 0% |
| 30 | 0.272655 | 0.045443 | 0.19180% | 0.12695% |
| 60 | 4.610194 | 0.006113 | 8.89414% | 0.00898% |
| 90 | 2.315484 | 0.003535 | 3.46523% | 0.00313% |
| 120 | 1.141553 | 0.025759 | 1.83633% | 0.01758% |

Before the correction, 78 of 120 frames passed. Frame 50 was the first to fail tolerance. Afterward all 120 passed. The maximum mean error was 0.181 levels (frame 51). The largest share of pixels over 16 was 0.4% (frame 42), against the 3% limit. Minimum foreground precision was 99.66% and minimum recall was 99.85%. [Every frame before and after](sequence.json)

## Collection ledger

All 552 source hashes and import outcomes agreed with the preceding ledger. All 311 playable presets ran through the old and corrected frame-input functions with the same 120 ticks, viewport and synthetic audio. The 27 whose GPU buffers were byte-identical retain their earlier measurements. The other 284, including *tiling the tube*, were replayed against fresh native images at all five checkpoints. All 1,420 measurements completed. One Chrome launch aborted before a page opened. The entire eight-preset batch was repeated and contributed only its completed measurements. [Updated ledger](corpus.json)

Two originals moved from divergent to matched. Alongside *tiling the tube*, *Flexi, Stahlregen, Nitorami + Shifter - shader authoring motivation set* now passes all five checkpoints. A fresh run of the previous renderer reproduced that preset’s failure at frame 30 against the same native PNG. Its frame-30 changed-pixel share fell from 64.165% to 0.134%. Across the collection six formerly failing checkpoints passed, and every previously passing checkpoint retained that result. Totals are **159 matched, 152 divergent and 241 import errors**. [Old-renderer control](transition-controls.json)

Type checking, lint, formatting, dead-code checks, 355 unit tests on the integrated checkout and all 37 standard hardware browser cases passed. Zero browser cases were skipped. Remaining texture-seam behavior is documented in the frame-60 substitutions above.

## Reproduction

1. For the substitution experiment, generate the [three native runs](NATIVE.md). Use a disposable checkout of the prior renderer at `910b4eb`, apply [browser.patch](browser.patch), and run `bun run build`. Set `MLEKO_STAGE_PRESET` to the original preset file, `MLEKO_NATIVE_DIR` to the ordinary native run, and `MLEKO_WARP_REFERENCE` to the native raw-warp reinjection run. Execute `bunx playwright test -c apps/playground/playwright.config.ts tube.spec.ts` with a fresh output directory.
2. For ordinary playback, use the [standard native build and pinned originals](../RESULTS.md#reproduce-the-collection-run-on-macos) and the commands below in Mleko. Omit `MLEKO_ALL_FRAMES` from both commands to reproduce just the five corpus checkpoints. Preset bytes, adapter, size, signal and tolerances must agree with the collection protocol.
3. To reproduce collection-wide qualification, run `python3 verification/native/batch.py "$work/presets" "$native" "$work/clock-full" --baseline verification/classic/shader-polar/corpus.json --full` with sufficient space for native and browser captures. Its nonzero exit retains importer and visual failures in the report.

```sh
preset="$work/presets/Milkdrop-Original/martin - tiling the tube.milk"
MLEKO_ALL_FRAMES=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" MLEKO_CAPTURE_ONLY=1 \
  bun verification/native/corpus.ts "$native" "$preset" > "$work/tiling-capture.log"
manifest=$(sed -n 's/^Native comparison manifest //p' "$work/tiling-capture.log")
bun run build
MLEKO_ALL_FRAMES=1 MLEKO_RGB_MASK=1 MLEKO_MILK_CORPUS="$manifest" \
  bunx playwright test -c apps/playground/playwright.config.ts -g 'native comparison' --output "$work/tiling-browser"
```
