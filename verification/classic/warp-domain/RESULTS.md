# Frame-60 warp domain errors

Five originals gained five-checkpoint matches against seeded projectM 4.1.3 on an Apple M4 Pro. We compared 640 × 400 hardware WebGPU output on the synthetic audio fixture. The renderer carries NaN through per-pixel assignments and follows the reference executable’s unordered `below` comparison. The evidence covers this build of projectM with fast math enabled.

| Original | Native vertices with NaN translation at frame 60 (of 825) | Prior warp outliers on identical input texture | Corrected warp outliers | Ordinary display outliers before → after |
| --- | ---: | ---: | ---: | ---: |
| Cerebral Demons – Stars Remix | 37 | 7,704 | 0 | 3.03984% → 0.00078% |
| 3am Somewhere | 15 | 2,415 | 0 | 3.31836% → 0% |
| girlie affairs | 0 | 0 | 0 | 20.03125% → 20.03125% |

An outlier exceeds 16 byte levels in any RGB channel. In the first two originals a negative base reaches a fractional power. The result travels through an intermediate register to the mesh translations. Substituting native UVs into the prior renderer removed every warp outlier with the texture held fixed. The minimal fixture verifies the translation across the sign boundary and samples the resulting displayed red pixels. [Mesh and substitution controls](warp-controls.json) · [Regression fixture](../../fixtures/warp-nan.milk)

## Pixie Party Light

Extending NaN lifetime alone broke frame 30 of *Pixie Party Light (With Liquid Refreshment Mix)*. Mean absolute RGB error rose from 0.00099 to 45.91288. Native mesh probes showed that its second power could produce NaN before a lower clamp returned 0.01. Across all 825 vertices, native `below` returned one with NaN on the left, on the right or on both sides. Native `above` returned zero for all three. Restoring the observed comparison recovered the original frame-30 score, with zero outliers, and cleared frames 60, 90 and 120. [Native operand and clamp reproduction](probe-clamp.py)

## Remaining frame-60 mismatch

In *girlie affairs*, the first motion draw outliers appeared at frame 2. Supplying the native incoming feedback to each frame kept every displayed comparison within tolerance through frame 60. At frame 60 it reduced mean RGB error from 4.76438 to 0.03846 and outliers from 20.03125% to 0.03594%. Its warp on the controlled texture already passed. To isolate the remaining error, hold the frame-60 composite inputs fixed and replace the main feedback texture and blur textures independently. [Prior consecutive ordinary and equal-history draws](prior-60-frames.jsonl.gz) · [NaN-propagation candidate before the Pixie clamp correction](nan-propagation-60-frames.jsonl.gz)

## Qualification and reproduction

The 552 original hashes matched the prior collection. Of 485 imports, 355 contain per-pixel equations. During 120 ticks the scanner detected a NaN assignment or unordered lower comparison in 16. Those 16 and the girlie control were replayed from reset against fresh native references at frames 1, 30, 60, 90 and 120. Of 85 comparisons, 84 passed. Ten gained a pass, zero lost one. The other 468 imports retain their prior scores. The five promotions were *Cerebral Demons – Stars Remix*, *3am Somewhere*, *9-7-02*, *Pixie Party Light (With Liquid Refreshment Mix)* and *Painful Plasma (Multi-Wave Mirrored Rage (Triangle Tweak))*. [Scan hits](affected.json) · [Individual outcomes](cohort-outcomes.json) · [Checkpoint summary](checkpoint-summary.json) · [Combined ledger](corpus.json)

The production build, type check, lint, formatting and dead-code checks passed. All 428 unit tests and 93 ordinary hardware-browser tests passed. The native regression probes reproduced both unordered comparison cases at all 825 vertices.

Use the [seeded reference instructions](../RESULTS.md#reproduce-the-collection-run-on-macos), the [warp mesh capture patch](../warp-inputs/native.patch) on its documented attachment build, and the [draw-series instructions](../shape-sampler/RESULTS.md#reproduction) with [the three frame-60 subjects](subjects.json). The prior renderer is a72ed04. The compressed series each contain one JSON record per original. The two playback modes and stage arrays follow the shape-sampler format.

Run the native comparison matrix with the instrumented reference and the original Pixie preset. Run the selection scan in a disposable copy of the corrected renderer. The scan patch adds measurement callbacks. Production replay uses the ordinary build.

```sh
study=verification/classic/warp-domain
prior=verification/classic/spiro-point-cells/corpus.json
python3 "$study/probe-clamp.py" "$reference" "$pack/Milkdrop-Original/Rozzor & Esotic - Pixie Party Light (With Liquid Refreshment Mix).milk" packages/mleko/assets
# Disposable scan checkout
git apply "$study/scan.patch"
cp "$study/scan.ts.in" "$study/scan.ts"
bun "$study/scan.ts" "$pack" "$prior" > "$output_scan"
# Ordinary production checkout
selector=$(python3 -c 'import json,re,sys; print("^(?:"+"|".join(re.escape(r["name"]) for r in json.load(open(sys.argv[1])))+")$")' "$study/cohort-outcomes.json")
python3 verification/native/batch.py "$pack" "$reference" "$output" --baseline "$prior" --select "$selector"
python3 verification/native/closeout.py "$prior" "$output"
```
