# Static custom blur ranges

All 14 originals with a custom blur range as their first diagnostic cleared it. Three now render. At 640 × 400 on the Apple M4 Pro, 14 of their 15 checkpoints meet the existing projectM 4.1.3 image tolerances. Eleven originals reach a further import diagnostic. The scan checked the hashes of all 552 original files. The 361 prior imports emit identical stage shaders to the shader tangent baseline and carry forward their measured results. [Cohort outcomes](cohort.json) · [Full corpus measurements](corpus.json)

| Newly admitted original | Passing frames | Divergent frames |
| --- | --- | --- |
| Martin – liquid arrows | 1, 30, 60, 90, 120 | None |
| cope – digital sea | 30, 60, 90, 120 | 1 |
| martin – musicogenic epilepsy | 1, 30, 60, 90, 120 | None |

*Liquid arrows* reads the first blur level. *Musicogenic epilepsy* declares custom parameters but samples no blur level, so importing it requires no blur passes. *Digital sea* reads all three.

On frame 1 of *digital sea*, mean absolute RGB error was 9.84 levels and 3.67% of pixels exceeded a 16-level channel difference. Both foreground masks were empty. The first differing draw remains untraced.

## Native controls

The warp produces a horizontal gradient. The composite puts the three decoded blur levels in red, green and blue. Each horizontal blur pass expands its input relative to the preceding level before the intermediate texture quantizes it. The preset shader's GetBlur function restores that level's absolute interval. The source clamps each deeper interval within the previous one. This implementation specializes the stage shaders once for static preset values. Per-frame range equations remain outside this batch.

The [nested interval fixture](../../fixtures/custom-blur-ranges.milk) exercises three different ranges, including a second-level maximum that exceeds the first. Native frame 30 gives RGB (32, 64, 128) at (8, 200), (128, 130, 133) at (320, 200) and (223, 223, 191) at (632, 200). These samples distinguish the low limits, interior gradient and high limits. [Native capture](30.png)

For widths below 0.1, projectM 4.1.3 sets both bounds to the midpoint minus 0.05. Later levels inherit the collapse. The [narrow interval fixture](../../fixtures/collapsed-blur-ranges.milk) sets level two to [0.5, 0.55]. Its decoded green and blue channels stay at 121 and 112 across the gradient while red still varies. Widmo uses a constant encoding for a collapsed target because the GetBlur decode multiplies its sample by zero. These comparisons qualify the decoded colors. [Native capture](collapsed/30.png) · [Verification record](checks.json)

At the five checkpoints, the nested gradient stayed below 0.00053 mean absolute RGB levels and the collapsed gradient matched pixel-for-pixel. The production build, type checking, lint, formatting and dead-code analysis passed. All 405 unit tests and 65 hardware suite tests passed. Two separate original replays produced identical measurements at all 15 checkpoints.

## Reproduction

Run the unit and hardware suites from the repository root. Use the pinned native reference executable built by the verification harness and a fresh output directory for the cohort. Its nonzero comparison exit records the divergence in *digital sea*.

```sh
bun run test
bun run gpu
WIDMO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$reference" verification/fixtures/{custom,collapsed}-blur-ranges.milk
python3 verification/native/batch.py "$presets" "$reference" "$newOutput" \
  --baseline verification/classic/shader-tan/corpus.json --select '^Unsupported custom blur range$'
```
