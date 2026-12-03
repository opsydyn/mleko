# Animated darken and coupled frame filters

*Ocean of Light* assigns darken twice, sets solarize to zero and then assigns brighten from 1 − darken. It is the only original with executable frame code referencing darken. Scanning the pinned collection for the coupled registers identified one further writer, *Altars of Harlequin’s Madness (Dark Disorder Mix)*, which assigns solarize from beat.

| Newly importable original | Passing checkpoints | Largest mean RGB error (0–255) | Largest percentage of pixels above tolerance |
| --- | ---: | ---: | ---: |
| Ocean of Light | 5/5 | 0.08624 | 0.01485% |
| Altars of Harlequin’s Madness | 5/5 | 0.00233 | 0% |

All ten native images contained spatial variation. The full scan verified the hashes of all 552 files. The previous 479 imports had unchanged stage shaders and no frame or frame-init references to these three registers. Their measurements carry forward. Across the corpus **392 match, 89 render with differences and 71 fail import**, including eight known native load rejections. [Cohort outcomes](targets.json) · [Checkpoint summary](checkpoint-summary.json) · [Corpus ledger](corpus.json)

## Which value reaches the draw

projectM 4.1.3 loads bDarken, bBrighten and bSolarize as booleans. It copies each flag into its own EEL register before init and before each frame. Equations can overwrite those registers with signed or fractional values and read them later in the same frame. For each of the classic and programmable paths, the native Q trace matched the predicted nine init, frame-entry and post-assignment values on every one of 120 frames.

The classic renderer draws its filters in brighten, darken, solarize, invert order. Filters::Draw checks presetState.darken. Filters::Darken blends with source factor zero and destination factor GL_DST_COLOR. At byte value x, the measured result was round(x²/255) in every channel. Holding all downstream Q inputs fixed and toggling only bDarken changed all 256,000 classic pixels at all five checkpoints. Independent flips of the static brighten and solarize flags also changed every pixel. On the pass-through programmable path all three static flips changed zero pixels.

The [gradient fixture](../../fixtures/animated-darken.milk) routes nine register reads into RGB. Replacing the animated filter assignments with literal inputs that preserve those reads yielded byte-identical native output on both draw paths. Separately, forcing only the filter assignments to nine in copies of the two originals left every native checkpoint byte-identical. These observations allow frame equations to affect authored shader inputs while keeping the final filter selection static. [Native controls](checks.json)

The retained WebGPU fixture had zero pixels outside tolerance at all five checkpoints. All 422 unit tests, 86 ordinary hardware browser tests, type checking, lint, formatting, dead-code analysis and the production build passed. [Fixture measurements](fixture/metrics.json)

## Reproduction

Use the pinned seeded reference from verification/native/build.sh. For the Q-register controls, apply the [register probe](../rotation-q/native.patch) after seed instrumentation and rebuild. Supply the pinned pack and fresh output directories.

```sh
python3 verification/classic/animated-darken/controls.py "$probed_reference" "$pack" "$work/controls"
cmp verification/classic/animated-darken/checks.json "$work/controls/checks.json"
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison animated-darken'
python3 verification/native/batch.py "$pack" "$reference" "$work/replay" \
  --baseline verification/classic/animated-invert/corpus.json --select 'animated parameter (darken|brighten|solarize)'
python3 verification/native/closeout.py verification/classic/animated-invert/corpus.json "$work/replay"
```

These captures use an Apple M4 Pro, 640 × 400 viewport and the standard synthetic audio fixture. The native harness retained its existing pre-readback GL 0x500 diagnostic.
