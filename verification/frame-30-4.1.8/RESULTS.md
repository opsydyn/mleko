# Frame-30 parity against projectM 4.1.8

12 December 2026 · [ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Before](../first-frame-4.1.8/after.json) · [After](after.json)

| Field | Finding |
| --- | --- |
| result | complete |
| claim | All 12 presets whose first missed checkpoint was frame 30 now pass every frame from 1 through 120. |
| evidence | 215 → 1,440 passing frames out of 1,440. All 552 originals now pass frames 1 and 30. |
| remaining uncertainty | Four originals first miss at checkpoint 60. The full collection has five sampled frames per preset. |
| next | Trace the first failing tick of each remaining preset with the same input and thresholds. |

## Full collection

| Metric | Before | Equations only | Combined |
| --- | ---: | ---: | ---: |
| All five checkpoints | 524 | 545 | 548 |
| Passing checkpoints of 2,760 | 2,686 | 2,742 | 2,751 |
| Exact RGB frames | 1,098 | 1,124 | 1,127 |
| Mean absolute RGB error | 0.508399 | 0.065560 | 0.035601 |

| Frame | Before | Combined |
| --- | ---: | ---: |
| 1 | 552 | 552 |
| 30 | 540 | 552 |
| 60 | 533 | 548 |
| 90 | 531 | 549 |
| 120 | 530 | 550 |

The [checkpoint summary](checkpoint-summary.json) and [outcomes](cohort-outcomes.json) show 65 gains and zero losses. No checkpoint's mean RGB error rose. Of 2,760 browser PNG hashes, [107 changed](png-hashes.json).

The [equations-only run](equations-only.json) changed single ampersand precedence and signed integer conversion, near-zero thresholds and domain handling. It recovered 11 targets and ten later misses. The combined build also preserves the base sign for literal shader powers of one. That recovered three ORB presets, Magma Pool, Dark Omen and Temporal Rift. In Magma Pool the first two frames were RGB-exact before the fix. The noise term began to affect visible pixels on frame 3 and the first threshold failure was frame 5. The signed value steers feedback sampling.

## Focused sequences

The [measurements](measurements.json) include the source, trace, bundle and PNG hashes. Error is mean absolute RGB difference in 8-bit channel levels. Across all 1,440 frames it fell from 16.268900 to 0.000667. Exact RGB frames rose from 41 to 339. The [unchanged gate](../../apps/playground/browser/pixels.ts) permits mean error ≤3 and up to 3% of pixels with any channel off by more than 16. Precision and recall must each reach 0.90 where defined.

| Original | First failed frame before | Frames passing of 120 | Frame 30 error |
| --- | ---: | ---: | ---: |
| Bmelgren & Krash - Rainbow Orb Peacock (Lonely Signal Gone Mad Mix) | 11 | 24 → 120 | 1.183831 → 0.000000 |
| Idiot - 9-7-02 (Remix 2) | 2 | 1 → 120 | 6.768272 → 0.000134 |
| Idiot - 9-7-02 | 2 | 1 → 120 | 53.428104 → 0.000034 |
| Idiot - Star Of Annon | 5 | 4 → 120 | 5.631060 → 0.000000 |
| ORB - Magma Pool | 5 | 4 → 120 | 2.435161 → 0.000060 |
| Rovastar & Idiot24-7 - Marphet's Shrine | 2 | 1 → 120 | 83.457251 → 0.014557 |
| Rovastar & Krash - Rainbow Deflection | 2 | 40 → 120 | 0.368620 → 0.000000 |
| Rovastar & Loadus + Zylot - FractalDrop (Spark Machine v2.0) | 2 | 1 → 120 | 16.091884 → 0.000016 |
| Rozzor & Rovastar - Shame Turns inTo Change | 2 | 31 → 120 | 5.533737 → 0.000141 |
| Rozzor & Unchained - Painful Plasma (Multi-Wave Mirrored Rage (Triangle Tweak)) | 16 | 61 → 120 | 1.073539 → 0.000451 |
| Unchained & Rovastar - Rainbow Obscura | 4 | 3 → 120 | 28.729878 → 0.000060 |
| yin - 191 - Temporal singularities | 5 | 44 → 120 | 5.959492 → 0.000000 |

| Frame 30 | Before | Combined | Native |
| --- | --- | --- | --- |
| Idiot – 9-7-02 | ![Before](idiot-before-30.png) | ![Combined](idiot-after-30.png) | ![Native](idiot-native-30.png) |
| ORB – Magma Pool | ![Before](magma-before-30.png) | ![Combined](magma-after-30.png) | ![Native](magma-native-30.png) |

## Scope and reproduction

Follow the [collection procedure](../blur-4.1.8/RESULTS.md#reproduction) using baseline `e196c77`. For the intermediate build apply only the change to `packages/mleko/src/eel.ts`. Both candidates replayed all 552 sources. The baseline scores come from the previous full run. Every source, synthetic audio trace and native checkpoint was verified against the [retained hashes](../blur-4.1.8/png-hashes.json). Eleven native sources use joined lines. The [native warnings](../blur-4.1.8/native-warnings.json) include 122 zero-texture diagnostics and two shader diagnostics, so native output can include fallback behaviour.

Use fresh native captures with `MLEKO_ALL_FRAMES=1` for both browser builds on the 12 originals above. All 60 overlapping checkpoints reproduced the native and both browser PNG hashes. The two new controls [eel-feedback](../fixtures/eel-feedback.milk) and [shader-signed-base](../fixtures/shader-signed-base.milk) went from zero passes to ten RGB-exact checkpoints. The broader comparison held at 195/195. Historical 4.1.3 replay held at 117/120 with all 120 browser PNGs byte-identical.

These measurements cover Apple M4 Pro, macOS OpenGL and Chrome WebGPU, 640 × 400 at DPR 1, 48 kHz synthetic stereo and 60 logical steps per second. They do not establish live presentation timing or parity across GPUs.

The new equation and signed-power unit tests failed before their respective fixes. The new browser check failed on the archived baseline. With concurrent corpus rendering, 189 of 190 browser tests passed and one DJ blend check timed out. The isolated DJ and fidelity run passed all 16 checks including that test and the new assertion. The workspace passed 1,333 tests with nine skipped. Build, type checking, lint, formatting, dead-code checks and 21 retained checksums passed. Vite reported its large-chunk warning.

Recommendation — needs follow-up on Geiss – Cauldron – painterly 5 (60), Geiss – Liquid Beats (60, 90), cope – the drain to heaven and martin – volcano (60, 90, 120 each).
