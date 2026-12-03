# Multiple sampled images in a MilkDrop stage

| Work receipt | Outcome |
| --- | --- |
| Result | complete |
| Claim | Six more originals import. Five match all checkpoints. |
| Evidence | All 472 imports replayed at five checkpoints, a three-image GPU fixture, three native negative controls and a shared-texture lifecycle test. |
| Remaining uncertainty | The Shakes diverges. Two cohort members still fail shader translation. Corpus-wide, 88 originals diverge and 80 fail import. |
| Next | Trace the common per-frame equation diagnostic involving beat across eight originals against projectM. |

## Corpus replay

The importer scan verified the source hashes of all 552 originals against the previous ledger. The hardware replay completed **2,360 checkpoint comparisons** across all 472 imports on the Apple M4 Pro. All 466 previous imports reproduced every recorded metric. The batch gained 25 passing checkpoints and lost zero. The corpus now has **384 matches, 88 visual mismatches and 80 import failures**. Every comparison had five completed measurements. No browser tests were skipped.

Type checking, lint, formatting, dead-code checks, the production build, 418 unit tests and 83 ordinary GPU browser tests passed. The extended partial-release test also passed independently. The native capture harness logged its existing pre-readback GL 0x500 diagnostic. Recommendation: merge.

[Full corpus ledger](corpus.json) · [Eight cohort outcomes](targets.json) · [Checkpoint summary](checkpoint-summary.json)

## Eight-original cohort

| Original | Five-checkpoint result |
| --- | --- |
| Geiss — Myriad Mosaics | Matched with 2D low-quality noise and 3D high-quality noise in warp. |
| Geiss — Myriad Spirals | Matched with the same mixed dimensions in warp. |
| Goody — Acid Angel — REvisitation | Matched with both 2D noise qualities in composite. |
| Goody — The Shakes | Rendered and diverged at all five checkpoints. The native binding audit recorded a composite compilation diagnostic for mfnoise and a default composite that only samples main. |
| martin — glass corridor | Matched with nearest-repeat low-quality noise and linear-repeat high-quality noise. Its composite also samples a missing image. |
| martin — night in the forest | Import reaches an unsupported float2x2 declaration in the shader prelude. |
| martin — no religion | Import reaches an unsupported double3 declaration. |
| martin — soma in pink | Matched with both 2D noise qualities in warp. |

All six native references had spatial variation at four or more checkpoints. [Per-original native bindings](../texture-bindings/bindings.json)

## Independent texture and lifecycle controls

The [fixture](../../fixtures/multi-images.milk) routes three textures to separate color channels. Red uses nearest-repeat 2D low-quality noise, green uses linear-repeat 2D high-quality noise, and blue samples a high-quality volume at a time-dependent depth. The native binding probe confirmed three distinct texture objects. Instrumented and control projectM produced identical PPM bytes at all five checkpoints. [Native bindings](fixture/bindings.txt) · [GPU comparison](fixture/metrics.json)

Each deliberate error below failed the standard image thresholds at every checkpoint. At frame 120:

| Fixture | Mean RGB error on the 0–255 scale | Pixels outside tolerance |
| --- | ---: | ---: |
| Widmo against native | 0.72 | 2.16% |
| Use low-quality noise for both 2D reads | 22.85 | 85.3% |
| Use linear filtering for the nearest read | 10.95 | 66.5% |
| Always sample volume depth zero | 15.74 | 78.8% |

The three negative controls were rendered in projectM against the original native reference. The [measurements](controls.json) retain all five frames.

The browser lifecycle test uses both a 2D texture and a volume in warp and reverses their order in composite. The session had five live textures while both sources were active, four after retaining only the shared volume, two after switching to First Light and zero after close. A four-bind-group device can supply three sampled images per stage with the new layout. Other adapter limits and other drivers remain unqualified.

## Reproduction

From the repository root, use the pinned projectM executable built by verification/native/build.sh. The controls script requires a fresh output directory.

```sh
python3 verification/classic/multi-images/controls.py "$reference" "$work/controls"
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'multi-images|reversed slots'
python3 verification/native/batch.py "$pack" "$reference" "$work/replay" \
  --baseline verification/classic/missing-images/corpus.json --full
python3 verification/native/closeout.py verification/classic/missing-images/corpus.json "$work/replay"
```
