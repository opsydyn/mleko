# Two frame-30 composites and custom shape draw order

On Apple M4 Pro, the seeded projectM 4.1.3 reference and Chrome hardware WebGPU rendered each original with the same synthetic audio at 640 × 400. Replacing the main texture immediately before the final draw cleared every frame-30 RGB outlier for both originals. GPU readback verified the replacement bytes. Both composites read main. The gentle happiness composite also samples the bundled deterministic HQ noise, which stayed on its normal binding. [Per-original metrics and texture hashes](composites.json)

| Frame-30 composite | Ordinary mean RGB error | Ordinary outlier fraction | Mean RGB error with native main | Outliers with native main |
| --- | ---: | ---: | ---: | ---: |
| dots (layered) | 1.99715 | 6.4359% | 0.000013 | 0 |
| gentle happiness | 7.41703 | 14.1180% | 0.000323 | 0 |

## The first visible draw in dots (layered)

The native feedback image first lights up on frame 3. The warp matched exactly. Shape 0 then rendered 13 overlapping instances with green fills and white outlines. Native and Mleko evaluations agreed on x, y, radius, alpha, bass attenuation and mid attenuation to within 2.1e-11 across all 156 instance evaluations in the first four frames, including the inactive shapes. Native draws each instance’s fill followed by its outline. Mleko had batched the fills together for shapes with fixed sides, texture mode and blend mode. Earlier outlines appeared over later fills. [Draw measurements](shape-draw.json)

Reusing the existing per-instance vertex range path for these outlined shapes eliminated all 134 frame-3 outliers after shape 0. The maximum channel difference fell from 255 to 2. The independent two-square fixture checks the covered edge at pixel (358, 200). Before the change it read RGB (89, 166, 0). After the change it read (0, 255, 0), exactly as in projectM. The full fixture still has small outline coverage differences, so the regression checks this interior pixel as well as whole-image tolerance. [Fixture](../../fixtures/overlapping-shape-outlines.milk) · [Native frame 1](fixture/1.png)

## Where gentle happiness first differs

The first warp draw differed at two texels by one RGB level on frame 1. At frame 2 the warp matched exactly when supplied native incoming history and the previous blur. At frame 30 ordinary incoming history had 9,962 outliers, previous blur had 248, and the warp had 10,409. Supplying both native inputs reduced the warp to one differing texel by one level. These controls locate error in the accumulated inputs without establishing which recurrence causes the remaining checkpoint failures. [Stage metrics, raw pixel coordinates and controls](gentle-warp.json)

A trial using a CPU-computed vertex radius reduced the first-frame warp difference from two pixels to one and gained zero checkpoint passes. Disabling only the stock waveform in both engines reduced frame-30 outliers from 14.1180% to 4.5984%, still above the 3% limit. The shipped renderer retains its original radius and waveform behavior. On the identical native warp output, the stock waveform draw differed at 32 pixels on frame 2 and 30 pixels on frame 30. Both peaked at five channel levels. The subsequent border draw preserved those measurements. The next control is to compare the waveform vertices and line coverage at the 32 frame-2 pixels on a uniform background.

## Qualification and reproduction

The batch rescanned the pinned originals, selected every previously importable preset reported by the scene-descriptor comparison, and included gentle happiness. Nineteen originals were replayed at frames 1, 30, 60, 90 and 120. Eighteen passed all five. Both dots (layered) and LSD Zoomtunnel gained three passes. Gentle happiness passed frame 1. Six passes were gained and zero lost. The full ledger now contains 497 matches, 44 divergences and 11 import failures. [Selected originals](selection.json) · [Transitions](cohort-outcomes.json) · [Corpus](corpus.json)

To reproduce the draw controls, start from the [previous baseline](../final-imports/corpus.json) at commit abc136c. Run the instrumented reference with ORB_FRAME=30, MLEKO_HISTORY_SERIES=1 and MLEKO_ORB_DRAWS set to the capture directory. The decompressed frame-30 border attachment is the top-down RGBA main input. Use the [composite substitution probe](../eight-composites/control.spec.js.in) with levels empty. For the warp control, adapt the [paired warp capture](../distant-history/native.patch) and [browser stage readback](../distant-history/stages.patch) to frames 1, 2, 3 and 30 and blur level 1. Upload incoming history and previous blur before the warp draw. Compare the raw warp attachment before conversion to history. The no-wave control replaces only fWaveAlpha=0.068667 with zero in both copies of the original.

For ordinary qualification set PACK to the pinned original directory, REF to the seeded native executable and OUT to a fresh directory. Run from the repository root.

```sh
BASE=verification/classic/final-imports/corpus.json
SELECT=$(python3 -c 'import json,re;print("^(?:"+"|".join(map(re.escape,json.load(open("verification/classic/dual-composite/selection.json"))))+")$")')
python3 verification/native/batch.py "$PACK" "$REF" "$OUT" --baseline "$BASE" --select "$SELECT"
python3 verification/native/closeout.py "$BASE" "$OUT"
```

The batch returns a failing status for the measured gentle happiness divergence. Closeout checks for complete frame measurements before updating the ledger.
