# Animated frame invert

Two originals became importable. Both matched the native reference at frames 1, 30, 60, 90 and 120, with spatial variation in every native image.

| Original | Passing checkpoints | Largest mean RGB error (0–255) | Largest fraction of pixels above tolerance |
| --- | ---: | ---: | ---: |
| Eo.S. — pointfield 09 the gases beyond 85c | 5/5 | 0.01758 | 0.00313% |
| phat + Eo.S. — PeopleWhoEatAcid_phatColoursV2 | 5/5 | 0.18823 | 0.01680% |

A third original, *Ocean of Light*, writes invert but still reaches the animated darken diagnostic first. The 552-file scan verified every baseline file hash and found no other change in importability. All 477 previous imports had identical generated stage WGSL and none referenced invert in its frame equations. Their prior measurements carry forward. The ledger now records **390 matched, 89 divergent and 73 import failures**, including eight known native load rejections. [Cohort outcomes](targets.json) · [Full corpus](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## What reaches the draw

projectM 4.1.3 reads bInvert through PresetFileParser::GetBool. A positive signed-integer prefix sets the flag, with false as the default. PerFrameContext::LoadStateVariables copies the flag as 0 or 1 into the separate EEL register invert before init and before each frame. Equations in that frame can read the full numeric value of subsequent assignments.

On the classic path, FinalComposite creates the filter pass from the static preset flags. Filters::Draw reads the static invert flag after brighten, darken and solarize. Its final white draw with GL_ONE_MINUS_DST_COLOR and GL_ZERO produces the complement of the destination RGB. A programmable composite can respond through a Q register supplied by frame equations and has no automatic invert pass.

The [gradient fixture](../../fixtures/animated-invert.milk) copies the init value, frame-entry value and raw assignment into Q registers that determine the warp color. The five checkpoints exercise −2, 0, 0.25, 1 and 3. For both static flag settings, a control with literal Q values and no invert assignments matched the animated preset byte for byte on the classic and programmable paths. Flipping just the static flag in the literal control complemented every RGB byte at all five classic checkpoints. It changed zero pixels on the pass-through programmable path.

Independently, replacing only the frame assignment with invert=9 in control copies of each of the three originals gave identical native pixels at every checkpoint. These controls retain the real presets' other filters and equations. [Native observations](checks.json)

The retained WebGPU fixture had zero pixels outside tolerance at every checkpoint. All 421 unit tests, 85 ordinary hardware browser tests, type checking, lint, formatting, dead-code analysis and the production build passed. [Fixture measurements](fixture/metrics.json)

## Reproduction

Use the pinned native reference from verification/native/build.sh, the original preset pack and a fresh output directory.

```sh
python3 verification/classic/animated-invert/controls.py "$reference" "$pack" "$work/controls"
cmp verification/classic/animated-invert/checks.json "$work/controls/checks.json"
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison animated-invert'
python3 verification/native/batch.py "$pack" "$reference" "$work/replay" \
  --baseline verification/classic/animated-gamma/corpus.json --select 'animated parameter invert|Ocean of Light'
python3 verification/native/closeout.py verification/classic/animated-gamma/corpus.json "$work/replay"
```

Captures used the Apple M4 Pro, a 640 × 400 viewport and synthetic audio. The native harness retained its existing pre-readback GL 0x500 diagnostic. The batch runner exits nonzero for the remaining blocked original.
