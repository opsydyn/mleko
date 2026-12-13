# Seeded EEL rand

Of the 30 [selected originals](selected.json) whose first importer error contained rand, **13 now import and render**. Five matched native projectM at all five checkpoints and eight rendered with visual differences. The other 17 advanced to different importer diagnostics. No browser preparation failures or skipped cases were recorded.

The five checkpoint matches are *Eo.S. + Phat - cubetrace - v2*, *Krash - interwoven (nightmare weft)_Phats_Maybe_Ill_Go_To_A_Party*, *ORB - Saturns Rings*, *fiShbRaiN + Eo.S. + Phat - starburst totem pole* and *shifter - dark tides (eo.s+phat_whisps of doom mix)*.

The complete hash-verified rescan admitted 69 additional originals across the collection. All 185 previously importable originals still import. The [552-original ledger](corpus.json) records **110 checkpoint matches, 88 measured differences, 56 newly importable originals awaiting comparison, and 298 importer errors**. Prior image measurements are carried forward outside the 13 fresh comparisons. The [56 pending originals](pending-imports.json) are eligible for the next compatibility batch.

## Evaluator and replay

A direct call to the pinned projectM-eval C API confirmed exactly one argument. The evaluator floors its bound, clamps it to at least one, and multiplies it by the next unsigned MT19937 word scaled by 1/4294967295. The result can be fractional. The default native seed is 0x4141f00d. The [native probe](evaluator.c) and [recorded values](evaluator.txt) exercise rejected arities, negative and fractional bounds, lazy conditional branches, expression order and the second MT block. Mleko's regression tests failed on the original parser and match the measured values after the change.

A separate [playground control](../../fixtures/eel-rand.milk) exposes the sequence through actual shader colors. It consumes draws during preset initialization, disabled-wave initialization, shape initialization and per-frame equations. It advances past 624 draws before its final checkpoint. On Apple M4 Pro, all five sampled output images matched the native RGB bytes exactly. [Control measurements](control.json) · [Replay ownership decision](../../../docs/adr/0003-programmable-milk.md#eel-random-expressions)

All 289 unit tests and 29 retained hardware-browser cases passed. The 13 external comparisons ran separately and deliberately report the eight image mismatches. The native reference harness emitted its previously recorded GL 0x500 initialization/readback messages. Qualification uses 640 × 400, deterministic stereo audio and frames 1, 30, 60, 90 and 120. It establishes fresh-session playback on this hardware.

## Reproduction

1. Use the [pinned native build and preset collection](../RESULTS.md#reproduce-the-collection-run-on-macos). Compile evaluator.c with the projectm-eval/api header directory and the static libprojectM_eval.a from that build. Run it in a fresh process and compare stdout with evaluator.txt.
2. Run verification/native/scan.ts on the pinned preset tree. Check its relative names and SHA-256 values against the [previous full ledger](../thick-custom-waves/corpus.json). Filter the scan rows by selected.json and save the resulting object with a rows array as cohort.json.
3. Follow the collection capture instructions with cohort.json as the scan input, MLEKO_RGB_MASK=1, MLEKO_TEXTURE_DIR pointing at packages/mleko/assets, and the standard five checkpoints. Run verification/native/ledger.py on the Playwright report and five image measurements for each imported file. Run the retained browser suite separately without a corpus manifest to exercise the dedicated rand control.
