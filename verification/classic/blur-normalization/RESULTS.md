# Float32 blur normalization

Flexi’s *gold plated maelstrom of chaos* now satisfies all four image criteria at every frame of the 120-frame recording. Before the change, 14,658 of 256,000 pixels exceeded the 16-level tolerance at frame 120. Afterward, 2,353 did (0.91914%). Frame 120 remained the worst by changed-pixel fraction. [Full trajectory](flexi-timeline.json) · [Corrected frame 120](widmo-120.png) · [Original reference and previous result](../mixed-vector-product/RESULTS.md)

## Earliest over-tolerance pixels

Eight independent substitutions on each of frames 2–5 reproduced the 11 over-tolerance pixels on frame 5. Substituting native warp output left all 11. Substituting the native first horizontal blur intermediate left two. Supplying native blur level 1 to the composite eliminated all 11. With identical warp input, the previous implementation’s blur level 1 had 58 red and 36 green channel values differing by one. The corrected kernel reproduced native blur level 1 RGB exactly under this control. [Stage metrics](stages.json) · [RGB values at the 11 screen coordinates](frame-5-pixels.json)

In projectM 4.1.3, BlurTexture.cpp groups float weights before summing them to calculate a reciprocal gain. The effective denominator is 36.60000228881836 in both passes. Using the decimal literal 36.6 in WGSL rounds to 36.599998474121094. This affects which side of a half-level boundary is stored in an 8-bit target. A one-level change in the blur gradient displaces the composite’s lookup into the red feedback channel. The implementation computes each group’s weight, tap distance and reciprocal using the native float32 operation order. Frame scheduling and the host API are unaffected.

The [authored regression fixture](../../fixtures/blur-rounding.milk) alternates adjacent low-intensity rows and amplifies the blurred result by 32. On the native first frame the center RGB is (32, 96, 160). The preceding renderer returned (64, 128, 192). The new hardware test checks the native color at three interior points.

## Compatibility ledger

All 552 preset digests were checked. Every one of the 28 importable originals whose render graph contains the blur-1 target received a fresh projectM 4.1.3 reference and hardware Chrome comparison on Apple M4 Pro at 640 × 400 with deterministic stereo audio. Twelve matched and sixteen diverged. *Gold plated maelstrom of chaos* and *mindblob 2.0* gained matches. Every previous match retained that status. The other 524 entries carry forward their previous outcomes. Across the collection, 132 match, 122 diverge and 298 fail to import. [Updated ledger](corpus.json)

## Reproduction

Run the playground hardware suite for the rounding fixture. For the collection, follow the [native capture and original pack instructions](../RESULTS.md#reproduce-the-collection-run-on-macos). Run the batch comparator against the preceding mixed-vector-product ledger with --full, or select the affected originals by importing each source and selecting graph stages targeting target:blur1. Use the existing limits of 3 mean RGB levels, 3% of pixels over 16 and foreground precision and recall of at least 0.9. Divergent presets produce a nonzero comparison exit.

To regenerate the 120-frame Flexi trajectory, supply its single native comparison manifest with WIDMO_ALL_FRAMES=1 and WIDMO_RGB_MASK=1 to the programmable browser comparison, capturing all 120 native reference frames first. To reproduce the original stage interventions, use the [frame-120 probes](../flexi-frame-120/RESULTS.md) on the preceding f12aff2 revision with capture frames 2–5 and the same eight substitution modes. For the additional horizontal control, read the first intermediate immediately after glCopyTexSubImage2D on blur pass zero and substitute it just before Widmo reads target:horizontal1. Verify uploaded RGBA by readback. The checked-in screenshots and measurements are local hardware evidence for this preset collection and signal.
