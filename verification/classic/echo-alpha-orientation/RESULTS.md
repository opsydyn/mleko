# Echo alpha and orientation

All twelve originals cleared their first echo diagnostic. Six had stopped at echo_alpha, four at echo_orient and two at echo_orientation. Eleven render in hardware Chrome on the Apple M4 Pro at 640 × 400. Six pass all five standard checkpoints and 44 of 55 checkpoint comparisons meet the established tolerances. *PeopleWhoEatAcid_phatColoursV2* reaches an unsupported per-frame invert assignment. No visual comparison was possible for that file. [Per-original hashes and outcomes](cohort.json)

| Divergent original | Frames outside tolerance |
| --- | --- |
| Aderrasi – Songflower (Hybrid Plant) | 30, 90, 120 |
| Aderrasi – Songflower (Moss Posy) | 30, 60, 90, 120 |
| Stonecraft (Beetle Relief mix) | 60, 90 |
| Unchained – Quine | 120 |
| blarfff (Zebra puke mash-up by Stahlregen) | 120 |

The first differing draws in those five originals remain untraced. A complete rescan validated all 552 original hashes. The 384 prior imports have identical emitted stage shaders and contain no uncommented tokens for the three equation names. Their measurements carry forward. The ledger now holds 255 five-checkpoint matches, 140 rendered originals with differences and 157 import failures. [Full measurements](corpus.json)

## Values read by projectM 4.1.3

PerFrameContext registers echo_alpha and echo_orient. It initializes them from fVideoEchoAlpha and nVideoEchoOrientation before init equations and again before each frame. Equations in that frame can read the raw assigned values, including fractions and values outside the normal display ranges. The name echo_orientation has ordinary EEL variable lifetime. It starts at zero, accepts an init assignment and retains its value across frames. The three frame values are local to that equation context.

The classic VideoEcho draw uses the preset’s static alpha to enable the echo and blend its two passes. The weights are one minus alpha for the base and alpha for the reflected pass. The static orientation selects the second pass’s sampling axes using the signed remainder modulo four. Modes 0 through 3 select no reflection, horizontal reflection, vertical reflection and both reflections respectively. Negative remainders satisfy neither native flip test. Mleko previously used a bit mask on the original signed integer, which incorrectly flipped both axes for −1.

The [authored fixture](../../fixtures/echo-alpha-orientation.milk) records incoming registers, changes echo_alpha between −0.5 and 1.25, changes echo_orient between 2.75 and −0.25, and increments echo_orientation as a persistent counter. Its shader adds the resulting values to a two-dimensional gradient. A [literal control](literal.milk) supplies the expected values and uses a separate counter. Both native captures were byte-identical at frames 1, 30, 60, 90 and 120.

Changing only the literal control’s static alpha from 0.625 to 0.25 shifted mean RGB by 7.74–7.81 channel levels. Changing only orientation from 5 to 2 shifted it by 19.17–19.44. Orientations 5 and 1 yielded identical images, as did −1 and 0, at every checkpoint. [Native frame 60](60.png) · [Per-frame control measurements](checks.json)

The native comparison fixture met all five hardware checkpoints. The production build, strict type checks, lint, formatting and dead-code analysis passed. All 410 unit tests and 70 hardware suite tests passed, with zero hardware skips or retries.

## Reproduction

Use the pinned native comparator, the original pack revision recorded in the ledger and a fresh batch output directory. The comparison returns a nonzero exit for original presets that render outside tolerance.

```sh
bun run test
bun run gpu
MLEKO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$reference" \
  verification/fixtures/echo-alpha-orientation.milk verification/classic/echo-alpha-orientation/literal.milk
python3 verification/native/batch.py "$presets" "$reference" "$newOutput" \
  --baseline verification/classic/echo-zoom/corpus.json \
  --select 'Unsupported animated parameter echo_(alpha|orient|orientation)$'
```

For the static controls, capture separate copies of literal.milk with only fVideoEchoAlpha changed to 0.25, or only nVideoEchoOrientation changed to 2, 1, −1 or 0. Compare each against the original literal control, and compare the negative orientation directly with zero.
