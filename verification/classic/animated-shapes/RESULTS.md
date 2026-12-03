# Animated custom-shape parity

All 38 originals whose first diagnostic named animated shape sides, additive blending or texturing were rescanned. Twenty now import and render through frame 120. Fourteen match native projectM at all five checkpoints and six diverge. The other 18 reach another import diagnostic, including four that now stop at `tan`. [All 38 outcomes](cohort.json)

All 358 importable originals received fresh hardware Chrome replays on the M4 Pro, for 1,790 measured checkpoints. The 338 prior originals used their pinned native references from the feedback-alpha campaign, with every source hash checked. The 20 new imports used fresh captures from the same seeded reference executable. All 1,690 prior measurements reproduced exactly, including the existing frame-120 failure in *ORB - Acid Cycle [flexi composite]*. The new imports add 83 passing checkpoints out of 100. The 552-original ledger now records **235 matched, 123 divergent and 194 import errors**. [Full corpus ledger](corpus.json) · [Verification record](checks.json)

## Native controls

The fixture draws two overlapping instances of one shape slot. Each tick they exchange triangle and seven-sided geometry, ordinary and additive blending, and untextured and feedback-textured fill. The native reference truncates 7.8 sides to seven and clamps 2.9 to three. A flag of 0.9 truncates to zero, while −1.2 and 1.8 enable their respective modes. The following warp samples the prior attachment’s alpha into its red channel. This makes changes to draw order observable on later frames. [Authored preset](../../fixtures/animated-shape-instances.milk)

On the M4 Pro, hardware Chrome met the existing whole-image thresholds at frames 1, 30, 60, 90 and 120. At four interior sample positions on each of frames 1–4, RGB channels stayed within one level of native projectM. After 240 frames, pipeline, buffer and texture creation and destruction counts equalled their first-frame values. A control build changed only the submission order to group all instances by pipeline. The same assertions then failed on frames 2–4. At frame 3 the incorrect order missed one overlap channel by 89 levels. To repeat this control in a disposable checkout, change the shape stage construction to append every occurrence of the first variant before appending occurrences of the next variant, rebuild, and run the overlapping-instance browser test. A unit regression separately verifies the 100-side upper bound and per-instance reset of shape T registers. [Native frame 30](30.png) · [Architecture and ownership](../../../docs/adr/0003-programmable-milk.md)

Type checking, lint, formatting, dead-code analysis and the production build passed. All 402 unit tests and all 62 final hardware checks passed. The hardware suite and the separate 358-preset comparison ran with zero skips or retries.

## DJ test clock

The hardware suite initially failed the DJ test that takes a screenshot immediately after switching decks. It reproduced in three isolated runs on the previous production build and three on the candidate. The DJ Program presents the crossfader at the audible output time, which can lag the keyboard gesture. The test now supplies a zero-latency output timestamp for this deck-history check. It still requires the first screenshot to contain fully developed B feedback. This passed three consecutive focused runs. Production DJ code and device-latency tests use their existing clocks.

## Reproduction

Run the unit and hardware suites from the repository root. The native fixture images in this folder are the M4 Pro projectM 4.1.3 captures. To regenerate them, build the [pinned reference](../../native/build.sh) and run the comparison harness with the authored fixture.

```sh
bun run test
bun run gpu
WIDMO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$reference" verification/fixtures/animated-shape-instances.milk
python3 verification/native/batch.py "$presets" "$reference" "$newOutput" \
  --baseline verification/classic/feedback-alpha/corpus.json --full
```

The full batch rescans the pinned collection and reports visual differences with a nonzero exit code. Use the per-frame measurements to distinguish visual differences from incomplete captures.
