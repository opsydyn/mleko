# HLSL scalar assignment and interpolation

Four original presets previously reached GPU preparation errors. All four now render. Mleko takes the first component of a vector expression assigned to a scalar and broadcasts a scalar interpolation endpoint to the required vector width. Vector interpolation weights retain their individual components. The [native control](../../fixtures/shader-conversions.milk) exercises both conversions together. Its five hardware Chrome checkpoints each had a mean absolute RGB error of 0.000167 levels and zero pixels over the pixel tolerance. [Control measurements](control.json)

## Every-frame comparison

Native projectM 4.1.3 and hardware Chrome rendered 120 frames with the comparator's deterministic audio input at 640 × 400. A frame must meet all limits: mean absolute RGB error at most 3 levels, at most 3% of pixels differing by over 16 levels, and active-mask precision and recall of at least 0.90 when defined.

| Original | Frames within tolerance | First failure | Maximum mean RGB error |
| --- | ---: | ---: | ---: |
| pogo-cubes on tokamak matter | 78 / 120 | 79 | 24.01 |
| Cosmic Dust 2 – Tiny Reaction Diffusion Mix | 61 / 120 | 59 | 6.69 |
| Reaction Diffusion 3 (Lichen Mix) | 120 / 120 | — | 0.3931 |
| Pineal Massage | 1 / 120 | 2 | 78.24 |

Pineal Massage gives the earliest reproducible discrepancy to investigate. At frame 2 the active-mask precision and recall both exceed 0.999, but 4.27% of pixels exceed the colour tolerance. Comparing the intermediate warp and composite outputs at frame 2 would test which stage first introduces the discrepancy. [480 frame measurements and preset hashes](sequences.json) · [Mleko Lichen Mix frame 60](lichen-mleko-60.png)

## Collection regression

The importer rescanned all 552 pinned originals. Chrome rendered the 182 importable presets against retained native checkpoints for the same file hashes. All 98 previous matches passed again. Six of the eight prior GPU preparation failures now render. Lichen Mix, Fractopia vs bas relief and In death there is life passed all five checkpoints. The other three newly rendered presets diverged. Both remaining GPU preparation errors pass a three-component coordinate to a two-component texture sampler.

| Outcome | Before | After |
| --- | ---: | ---: |
| Within tolerance at five checkpoints | 98 | 101 |
| Rendered with a visual difference | 76 | 79 |
| GPU preparation error | 8 | 2 |
| Import error | 370 | 370 |

The full regression retained metrics and omitted browser video and per-preset screenshots to limit disk use. For the four traced originals, the five checkpoint measurements were identical in the initial image-producing run and the 120-frame run. [Per-original outcomes, diagnostics and measurements](corpus.json)

## Reproduction

Use the pinned presets, reference build and texture directory in the [collection instructions](../RESULTS.md#reproduce-the-collection-run-on-macos). For a fresh native and browser comparison of the full collection, run:

```sh
python3 verification/native/batch.py "$work/presets" "$native" "$work/conversions" \
  --baseline verification/classic/rand-frame/corpus.json --full
```

For the four full sequences, select the originals by their recorded hashes and set `MLEKO_ALL_FRAMES=1` for native capture and browser comparison and `MLEKO_RGB_MASK=1` for browser comparison. The workspace browser suite includes the conversion control using its retained native checkpoint images.
