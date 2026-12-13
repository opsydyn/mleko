# Custom waveform sampling against projectM 4.1.8

| Field | Finding |
| --- | --- |
| result | complete |
| claim | Authentic selects native PCM and spectrum samples on the measured inputs. |
| evidence | 120/120 thin-line frames and 25/25 static checkpoints match native RGB exactly. |
| remaining uncertainty | Two broader checkpoints still miss. Full collection and live cadence remain unmeasured. |
| next | Isolate frame 30 in What to do [Phat edit] and Postcard from Fractopia. |

[ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Frame metrics and SHA-256 hashes](measurements.json) · [Prior evidence](../outline-4.1.8/RESULTS.md)

## Comparison

Baseline `0b8fec7`. Mean absolute RGB channel error uses a 0–255 scale. Sets overlap.

| Input | Error before | Error after | Passing before → after |
| --- | ---: | ---: | ---: |
| Thin custom lines, every frame | 0.102888 | 0 | 45 → 120 / 120 |
| Five static controls | 0.429851 | 0 | 15 → 25 / 25 |
| Afterglow | 0.171090 | 0.144778 | 5 → 5 / 5 |
| Seven presets | 0.321719 | 0.317960 | 33 → 33 / 35 |
| Broader 39 inputs | 0.059595 | 0.057074 | 190 → 193 / 195 |

Frame 60 · [before](thin-before-60.png) · [after](thin-after-60.png) · [native](thin-native-60.png)

The [thin-line fixture](../fixtures/thin-custom-line-rows.milk) asks for 512 points and separation 120. Mleko previously drew 360 points. Native expands 480 PCM inputs to 512 points starting at zero. Exactly 41 of the 120 baseline frames matched native RGB. All 120 match after the correction.

The separate animated control switches between a skipped draw, an oversized request, two points and 137 points. The baseline rejected the per-frame assignment to samples. The new build matches native RGB at all five checkpoints. No baseline pixel score exists for this control.

Only Afterglow and thin custom lines changed in the broader set. No measured error rose. All 120 historical 4.1.3 replay PNGs remained byte-identical with 117 passes. All 21 historical checksums passed.

## Reproduction

Use the [previous capture procedure](../waveform-4.1.8/RESULTS.md#reproduction) from each checkout root with separate output directories. Generate the controls once and reuse the same native references for both builds.

```sh
python3 verification/sampling-4.1.8/controls.py "$work/samples"
MLEKO_ALL_FRAMES=1 capture "$ref418" "$work/samples/sampling-thin.milk"
capture "$ref418" "$work"/samples/{short,expanded,spectrum,clamped,sampling-thin}.milk
capture "$ref418" "$work/samples/animated.milk"
```

The broader and historical sets reuse the previous report's post-change browser captures as baseline and the same native manifests. The new controls use fresh projectM 4.1.8 OpenGL captures and Chrome WebGPU on Apple M4 Pro, 640 × 400, synthetic stereo at 48 kHz and 60 logical frames/s. Checkpoints are frames 1, 30, 60, 90 and 120. The [RGB gate](../../apps/playground/browser/pixels.ts) is unchanged.

Six new unit cases failed before implementation. The final workspace suite passed 1,325 tests with nine skipped. Both fidelity and custom-line Playwright suites passed all 12 tests. Build, types, lint, formatting and dead-code checks passed. These local results cover sample selection, leaving thick-dot rasterisation and broader preset compatibility open.

Recommendation — needs follow-up.
