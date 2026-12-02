# MilkDrop blur levels

The blur control draws stripes next to a horizontal luminance boundary. Its composite writes GetBlur1 to red, GetBlur2 to green and GetBlur3 to blue. Native projectM 4.1.3 generated the five reference PNGs here at 640 × 400. With a shared sampling offset for all horizontal passes, 18.73% of pixels exceeded the 16-level difference threshold. Using projectM’s direction for intermediate textures reduced mean RGB error from 4.248 to 0.355 levels. Zero pixels exceeded the threshold at any of the five checkpoints. Substituting the second native blur channel for the third changes 8.96% of pixels beyond the same threshold, above the 3% acceptance limit. [Control preset](../../fixtures/blur-pyramid.milk)

## Collection result

All 552 originals were rescanned and all 166 imports ran in hardware Chrome against fresh native projectM captures. At frames 1, 30, 60, 90 and 120, **96 matched, 70 visually differed, and 386 stopped during import**. All 95 previous matches still passed. Flexi’s *lorenz attractor* became a match. *martin - first try* also imported and rendered, but at frame 90 its changed-pixel fraction reached 4.38% against the 3% limit. The corpus command exited nonzero for the recorded differences and import errors. There were no missing browser outcomes. [Full per-file ledger](corpus.json) · [Lorenz attractor, frame 90](lorenz-frame-90.png)

Of the nine previously identified GetBlur2/GetBlur3 blockers, Lorenz passed, five next reached a shader assignment diagnostic, two reached `hue_shader`, and one reached animated `echo_alpha`. The collection scan also found *first try* outside that nine-file cohort. Across the entire collection 40 originals now report a shader assignment as their first error. Custom blur ranges and animated blur parameters remain unsupported. The measured scope is one GPU, one synthetic stereo input and five checkpoints per original.

The workspace gate passed all 13 tasks, including 257 unit tests and 16 hardware browser tests.

## Reproduce

Run the workspace GPU task for the retained three-channel comparison and the eight-texture resize and disposal test. To regenerate the independent references, pass the control preset to the pinned native capture tool. For the original collection, run the batch command below with the native executable and preset checkout from the [collection instructions](../RESULTS.md#reproduce-the-collection-run-on-macos).

```sh
python3 verification/native/batch.py "$work/presets" "$native" "$work/blur-comparison" \
  --baseline verification/classic/waveform-rows/corpus.json --full
```
