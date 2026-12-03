# Motion-vector coverage

The selected draws contain 4,741 native line segments. In each case the browser drew over the exact incoming projectM RGBA attachment using its native source colors in draw order. Both paths used source alpha and one minus source alpha for RGB and alpha. Native transform feedback supplied the start and end clip coordinates of each segment. The original and corrected browser shaders therefore saw identical geometry, independently of their motion-map sampler.

| Original | Frame | Segments | Fixed-endpoint mean RGB error, before → after | Pixels over 16, before → after | Mean RGB error sampling native map |
| --- | ---: | ---: | ---: | ---: | ---: |
| fiShbRaiN – crystal glasses | 2 | 2,961 | 1.81883 → 0.01140 | 10,768 → 0 | 0.01140 |
| Unchained – In Memory Of Peg | 2 | 456 | 1.26518 → 0.03587 | 3,735 → 11 | 0.03587 |
| Unchained – Picture Of Poison | 2 | 868 | 2.83148 → 0.05794 | 9,720 → 1 | 0.05790 |
| Unchained – Quine | 108 | 456 | 1.32689 → 0.01077 | 1,062 → 2 | 0.01077 |

In the first crystal glasses segment, the native blue intensities in columns 2–5 of row 397 were 0, 198, 38 and 0. Widmo produced 168, 207, 72 and 0. A perpendicular extrusion of the segment covered the extra pixel. For this x-major segment, projectM distributes intensity between neighboring rows at each covered column. For y-major segments it distributes intensity between columns. Applying this rule in screen pixels gave 0, 198, 39 and 0. The shared motion shader now extrudes along the minor screen axis.

The sampling control used the complete production vertex and fragment shaders, the nine native parameters and the captured RG16F texture. Reversing row order accounted for the OpenGL texture origin. The greatest change in mean RGB error between fixed and sampled endpoints was 0.000042. These controls cover four frames at 640 × 400 on Apple M4 Pro. Small residual coverage and blend differences remain. [Measurements](controls.json)

## Ordinary playback

A fresh scan verified all 552 source hashes. Comparing the generated stage code of all 411 imports at baseline d2e3b5f and the corrected revision identified 125 affected originals. Each ran from reset through frame 120. At frames 1, 30, 60, 90 and 120, 549 of 625 comparisons passed the existing RGB, changed-pixel and foreground gates. All four controlled originals recovered frame 120. The cohort gained 58 passing checkpoints, lost zero and went from 75 to 97 five-checkpoint matches. The 286 other importable originals retain their earlier evidence. [Affected originals and passing frames](cohort.json) · [Corpus metrics](corpus.json)

Type checking, lint, format, dead-code analysis, the production build, 411 unit tests and all 78 ordinary hardware browser tests passed. No hardware suite tests skipped or retried. Disk exhaustion interrupted the first corpus and suite attempts. Both reran with temporary RAM-backed artifacts. One corpus browser launch failed before capture and succeeded in an isolated retry. The ledger includes five measured frames per affected original.

## Reproduction

Use the pinned pack, synthetic stereo input and native build from the [collection instructions](../RESULTS.md). Apply the prior [series instrumentation](../feedback-growth/RESULTS.md#reproduction) to projectM 4.1.3, then apply [native.patch](native.patch) from the projectM source root with strip level 1. Set WIDMO_TEXTURE_DIR to the Widmo asset directory. The manifest needs each original's filename, SHA-256 and ordinary reference directory containing the five PPMs. The capture script checks all twenty displayed native frames byte for byte after instrumentation.

In disposable baseline and corrected Widmo checkouts, copy control.spec.js to apps/playground/browser/motion-control.spec.js. Run the fixed-endpoint probe once per revision. Its assertions describe the corrected renderer and its metrics are written before assertions. On the corrected revision repeat with MOTION_SAMPLE_MAP=1 and MOTION_RESULT=sampled. The measure script reads before.json, after.json and sampled.json from each capture directory.

```sh
python3 verification/classic/motion-vectors/capture.py "$MANIFEST" "$REFERENCE" "$SCRATCH"
export MOTION_JOBS="$SCRATCH/jobs.json"
bun run build
MOTION_RESULT=after bunx playwright test -c apps/playground/playwright.config.ts motion-control.spec.js
MOTION_SAMPLE_MAP=1 MOTION_RESULT=sampled bunx playwright test -c apps/playground/playwright.config.ts motion-control.spec.js
python3 verification/classic/motion-vectors/measure.py "$MOTION_JOBS"
```

The permanent browser regression loads an [authored preset](../../fixtures/motion-vector-coverage.milk) and checks twelve displayed blue-channel intensities against native frame 2. Regenerate the reference with WIDMO_ALL_FRAMES=1 and read columns 4–7 of rows 6–8 from 2.ppm.
