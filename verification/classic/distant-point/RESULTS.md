# Frame 30 of the distant point between

The 21-original replay gained 15 passing checkpoints and lost zero. Two originals gained full matches: *glowsticks v2 03 music shifter edit b (Stahl’s Reactive RMX V2i2)* and *dive*. The corpus now has 489 matches, 45 visual divergences and 18 import failures. [Cohort transitions](cohort-outcomes.json) · [Current corpus](corpus.json)

*The distant point between* now passes ordinary frames 1, 30, 60 and 90. At frame 120 mean RGB error is 3.7623 and 6.4184% of pixels exceed tolerance. Supplying both native textures reduces frame-120 mean RGB error to 0.00484 and the outlier count to zero. Replacing main and blur independently at that checkpoint would distinguish their contributions. [Frame-120 control](frame-120-control.json)

With projectM's main and first-level blur textures held fixed, the center blur sample already differed before any gradient subtraction. The four neighboring samples had mean channel errors between 0.927 and 0.930 on the 0–255 scale. After correcting the coordinate used to sample them, all five sampled images and both encoded gradient images matched the native display bytes exactly.

| Frame-30 measurement with identical textures | Prior mean absolute RGB error | Corrected mean absolute RGB error |
| --- | ---: | ---: |
| Center blur sample | 0.92890 | 0 |
| Horizontal gradient, encoded as 0.5 + 0.5 × dx | 0.46980 | 0 |
| Vertical gradient, encoded as 0.5 + 0.5 × dy | 0.61127 | 0 |
| Displaced main-image expression y | 7.66406 | 0.02493 |
| Final composite | 6.95146 | 0.01929 |

The fixed-input composite went from 16.594% of pixels above the 16-level error threshold to zero. The gradient probes resolve eight bits per displayed channel. Each native variant produced the original main and blur attachment bytes. Each WebGPU run verified both uploads by readback immediately before the draw. [Before metrics and digests](before.json) · [After metrics and digests](after.json)

## Coordinate alias

In projectM 4.1.3, MilkdropShader.cpp defines both composite coordinate names, `uv` and `uv_orig`, as `_uv.xy`. The warp shader defines `uv_orig` as `_uv.zw`. Widmo used a separate interpolated value for composite `uv_orig`, bypassing the half-texel adjustment on `uv`. The original takes all four blur samples through `uv_orig` and uses the resulting gradients to displace main-texture samples.

The translator now resolves the composite alias before parsing reads and writes. A two-direction fixture checks the initial coordinates, a read of `uv_orig` after writing `uv`, and a read of `uv` after writing `uv_orig`. The native center pixel is RGB (128, 128, 191). A unit regression covers the separate warp coordinates. [Fixture](../../fixtures/composite-uv-alias.milk) · [Native reference](fixture/30.png)

## Reproduce the controls

Use the pinned seeded projectM runner and the native attachment instrumentation from the [eight-composite study](../eight-composites/RESULTS.md). Start from Widmo commit 09c1ce8 for the prior measurements. Use absolute paths for the variables below. HELD is the directory containing the unmodified original's frame-30 main and blur1 attachments. Run from the repository root with copies of the current study files.

```sh
python3 "$STUDY/probe.py" "$REFERENCE" "$ORIGINAL" "$HELD" "$OUTPUT"
git apply --unidiff-zero "$STUDY/../eight-composites/browser.patch"
cp "$STUDY/control.spec.js.in" apps/playground/browser/distant-control.spec.js
bun run build
COMPOSITE_ROOT="$OUTPUT" bunx playwright test -c apps/playground/playwright.config.ts distant-control
```

Each probe exposes one expression from the same shader, with the original equations, warp and synthetic audio driving playback. The case directories contain the native frame, both captured inputs, WebGPU frame and measurements. Use the uninstrumented renderer for ordinary five-checkpoint qualification.
