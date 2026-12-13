# Eight composites with identical texture inputs

One more original, *Flexi + bdrv – what to do [Phat edit]*, passes all five projectM checkpoints. Replaying 18 originals gained four passing checkpoints and lost zero. The corpus now has 486 matches, 48 visual divergences and 18 import failures. [Five-checkpoint transitions](cohort-outcomes.json) · [Current corpus](corpus.json)

## What changed when the inputs matched

For every failing checkpoint of these eight originals we ran ordinary hardware playback and then supplied projectM's exact main texture immediately before the composite draw. For the four composites that read blur textures, we also supplied every referenced blur level. Each condition started a fresh playback. GPU readback verified each injected texture byte for byte. All 22 ordinary scores reproduced the prior ledger and all 40 newly captured native checkpoint images reproduced the earlier native images.

| Original | Failing frames tested | Result with every sampled history texture held fixed, before the fix |
| --- | --- | --- |
| Rainbow Orb Peacock | 30, 60, 120 | All pass |
| what to do [Phat edit] | 30, 60, 90, 120 | All fail |
| predator-prey-spirals | 120 | Pass |
| smashing fractals | 90 | Pass |
| the distant point between | 30, 60, 90, 120 | All fail |
| Free to Feel | 90 | Pass |
| Psychotic Roulette | 60, 90, 120 | All pass |
| organic light | 1, 30, 60, 90, 120 | All fail |

The first group of five passing controls localizes those checkpoint failures upstream of the final draw. For *the distant point between* and *organic light*, texture substitution alone leaves a visible discrepancy. These results identify where to investigate. They do not establish a particular upstream draw or shader operation as the cause. [Controls and GPU readback digests](controls.json)

## Confirmed shader translation difference

The native GLSL dump shows that the subtraction in the first UV assignment of *what to do* is inside the multiplication's right operand. projectM's HLSL parser resets binary precedence on a parenthesized type constructor. After a binary expression inside that group, the parser can continue past its closing parenthesis at the reset precedence. Mleko previously applied conventional arithmetic precedence. [Generated native assignment](native-uv-assignment.glsl)

A two-region fixture distinguishes that form from an otherwise identical constructor with no internal addition. Native red/green values are (102, 153) for the compound constructor and (77, 128) for the plain constructor. Hardware WebGPU matched the native fixture with zero mean RGB error at all five checkpoints. The ordinary playground browser suite now includes the fixture. [Preset](../../fixtures/shader-grouped-constructor.milk) · [Native frame](fixture/1.png)

With the same native textures at frame 30, the mean RGB error on the original fell from 8.199 to 0.000568. No pixel exceeded the 16-level tolerance on any of the four corrected controls. The ordinary five-checkpoint replay also passed. [Corrected controls](corrected-controls.json)

## Reproduction

Run the initial controls on the Mleko checkout at 81cc795. Use the seeded projectM native reference and the same preset revision and 640 × 400 synthetic-audio run as the previous ledger. Supply a native corpus manifest from the ordinary replay that includes all eight originals. Apply the native instrumentation from the [single-frame study](../girlie-composite/RESULTS.md), then apply this directory's native.patch with `patch -p1` from the projectM source tree and rebuild its library. From the disposable Mleko checkout, using copies of this study's files:

```sh
python3 "$STUDY/capture.py" "$MANIFEST" "$REFERENCE" "$NEW_OUTPUT"
git apply --unidiff-zero "$STUDY/browser.patch"
cp "$STUDY/control.spec.js.in" apps/playground/browser/controlled-eight.spec.js
bun run build
COMPOSITE_ROOT="$NEW_OUTPUT" bunx playwright test -c apps/playground/playwright.config.ts controlled-eight
```

The probe writes metrics for each condition into the case directory. For a corrected-worktree rerun of the four controls on *what to do*, use the Playwright filter `-g '1-(30|60|90|120)-both'` with the same native inputs. Use an ordinary uninstrumented build for corpus qualification.

The next isolated comparison is *organic light* at frame 1. Matching the main texture still leaves mean RGB error above 145. Compare its first sampled color and luminance gradient with projectM before tracing later feedback.
