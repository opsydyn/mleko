# Organic light at frame 1

*martin – organic light* now passes the five ordinary projectM checkpoints. All 11 originals selected by the stage-descriptor comparison passed on the Apple M4 Pro. The batch gained five checkpoint passes and lost zero. The current ledger records 487 matches, 47 visual divergences and 18 import failures. [Cohort transitions](cohort-outcomes.json) · [Corpus](corpus.json)

## First difference

Every native probe produced the same pre-composite RGBA8 main texture. We injected those bytes immediately before the hardware WebGPU composite draw and read them back to verify the substitution. Fourteen probes exposed intermediate expressions from the original. The first sample, its three neighbors and the luminance gradient encoded around 0.5 matched native display bytes. This measurement resolves one byte per color channel. The unquantized floating-point gradients were not read back.

| Held-input observation | Mean absolute RGB error before | After |
| --- | ---: | ---: |
| First sample and three neighbors | 0 each | 0 each |
| Encoded luminance gradient | 0 | 0 |
| Displaced sample | 0.000116 | 0.000116 |
| Intensity | 0 | 0 |
| Color derived from the reciprocal length of the phase vector | 218.551 | 0 |
| Final composite | 145.082358 | 0.000112 |

At composite line 35 the preset reads the global float2 variable `uv3` on the right side of its first assignment, in `.4 * cos(42 * uv3) + 64 * dz`. Running the original again reproduced the native bytes. Removing the cosine contribution produced the same encoded phase vector and the same final image. Explicitly assigning zero before that read produced a different phase vector and final image. The source variant with the cosine contribution removed also reproduced every ordinary native image at frames 1, 30, 60, 90 and 120. [Before](before.json) · [After](after.json) · [Counterfactual digests](native-controls.json)

The reference behavior depends on an unwritten GLSL value and the pinned native backend. The translator handles the measured form on a float2 global's first unconditional full assignment, when the cosine argument is a positive literal times that same variable. Any earlier assignment, including a single-lane or conditional write, cancels this handling. An independent shader uses different variable names, scale and input coordinates and includes an explicitly initialized control. At the center its native RGB is (51, 115, 51). The fixture is retained in the hardware browser suite. [Independent preset](../../fixtures/unwritten-cosine.milk) · [Native fixture frame](fixture/1.png)

## Reproduction

Use the 640 × 400 synthetic audio capture on projectM 4.1.3 described in the [preceding study](../eight-composites/RESULTS.md). Build that study's patched native library and use its native reference executable (a frame-one build also suffices for the intermediate probes). Run the following from the Mleko root with absolute paths. HELD is the native frame-one main texture from the eight-composite capture. Use checkout 956e6d0 for the pre-fix measurements, copying the study files from this revision.

```sh
python3 "$STUDY/probe.py" "$ORIGINAL" "$REFERENCE" "$HELD" "$OUTPUT"
python3 "$STUDY/counterfactuals.py" "$ORIGINAL" "$REFERENCE" "$OUTPUT"
git apply --unidiff-zero "$STUDY/../eight-composites/browser.patch"
cp "$STUDY/control.spec.js.in" apps/playground/browser/organic-control.spec.js
bun run build
COMPOSITE_ROOT="$OUTPUT" bunx playwright test -c apps/playground/playwright.config.ts organic-control
```

Each case directory contains the native PPM, captured main attachment, hardware PNG and comparison metrics. Use an uninstrumented build for ordinary replay. At frame 1 no displayed pixel exceeds the 16-level tolerance. Frame 120 has 0.0379% outliers. [Ordinary before](ordinary-before.png) · [Ordinary after](ordinary-after.png) · [Native frame](projectm.png)
