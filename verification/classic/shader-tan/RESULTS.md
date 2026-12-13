# Shader tangent parity

All 21 originals previously blocked on `tan` cleared that diagnostic. Three now render. Hardware Chrome and the seeded projectM 4.1.3 reference each rendered those three at 640 × 400 on the Apple M4 Pro with the existing synthetic audio. Eight of the 15 checkpoints met the established image tolerances. [Full metrics](corpus.json) · [Every changed diagnostic](cohort.json)

| Newly importable original | Passing frames | Divergent frames |
| --- | --- | --- |
| Geiss – Liquid Beats (janky ripple warp reflecto) | 1, 120 | 30, 60, 90 |
| martin – silversmith | 1, 30 | 60, 90, 120 |
| martin – unholy amulet | 30, 60, 90, 120 | 1 |

Both passing Liquid Beats checkpoints have empty foreground masks. Its frame-90 mean absolute RGB error reaches 58.30 levels. Unholy amulet misses only the mean error limit on frame 1, scoring 3.998 against a limit of 3. The cause of these differences remains open.

The other 18 originals expose 10 distinct diagnostics. The complete 552-file rescan verified the original hashes. All 358 previously admitted originals produced byte-identical stage shader code compared with the preceding commit. Their measurements carry forward from the animated-shapes hardware replay. The current ledger holds 361 renderable originals, of which 235 meet all five checkpoints.

## Native control

The warp shader evaluates a scalar angle, its negative and its value plus π. The composite evaluates a three-component vector with independently signed lanes. Both vary the angle vertically and encode the result as RGB. At pixel (160, 200) the native output is (163, 92, 163), demonstrating odd symmetry and periodicity after encoding. At (480, 200) the composite produces (92, 83, 163), distinguishing its three lanes. All pixels matched exactly at all five checkpoints. These controls cover finite radian inputs. Behavior at a tangent pole is unqualified. [Fixture](../../fixtures/shader-tan.milk) · [Native frame 1](1.png) · [Run evidence](checks.json)

Type checking, lint, formatting, dead-code analysis and the production build passed. All 404 unit tests and 63 hardware suite tests passed. A second replay reproduced the three original measurements at every checkpoint and the final build independently repeated the native fixture match.

## Reproduction

From the repository root, run the unit and GPU suites, then compare the cohort against its preceding ledger. The batch records all checkpoints and exits nonzero when measured differences remain.

```sh
bun run test
bun run gpu
MLEKO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$reference" verification/fixtures/shader-tan.milk
python3 verification/native/batch.py "$presets" "$reference" "$newOutput" \
  --baseline verification/classic/animated-shapes/corpus.json --select 'Unsupported shader symbol tan$'
```
