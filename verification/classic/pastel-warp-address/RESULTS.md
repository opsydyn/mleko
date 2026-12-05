# Pastel Primer warp sampling at frame 4

All nine frame-4 warp differences are cleared. Every RGBA byte at all 256,000 pixels agrees with projectM through frame 5 in ordinary synthetic playback on Apple M4 Pro at 640 × 400. The end-of-frame feedback history also matches through frame 5. Frame 6 is the first subsequent warp with differences. Four pixels differ by one RGB level and all four have matching alpha. [Per-frame counts and SHA-256 hashes](warp.json)

## Coordinate and color capture

Native projectM 4.1.3 wrote the coordinate used for the main texture lookup to a second floating-point render attachment while returning the sampled color to its ordinary attachment. Chrome WebGPU did the same. Both main-address probes reproduced their respective ordinary color attachments byte for byte, including all nine original differences between engines. The preceding three frames matched the native warp in every control. The records use top-down output coordinates. [Simultaneous measurements](coordinates.json)

| Frame-4 measurement | Observation |
| --- | --- |
| UV before scaling | Both lanes agreed at all nine locations. |
| Main sample address and ordinary color | Six X coordinates and seven Y coordinates differed. |
| Round the left product before adding the displacement | Six original pixels cleared, leaving three. Rounding only the right product left nine. |
| Add the rounded first vector lane into the destination UV lane, round that sum, then add the scalar product | Combined with the left-product correction, all nine cleared. Frame 5 also matched. |

The secondary attachment can itself change compiler optimization. Exposing the scaled main base on WebGPU changed the ordinary mismatch count from nine to three. That capture demonstrates the effect of rounding the base. Its coordinates cannot serve as a passive observation of the original shader. Exposing the unscaled UV, blur address, or final main address preserved the respective ordinary outputs.

The native UV update and the centered coordinate consumed by the blur sampler took different rounding paths. With the destination Y before accumulation denoted by A, the absolute noise product by B, and the bass product by C, the captured native Y matched `(A+B)+C`. The centered Y matched `(A+B)+(C-0.5)` at all 2,266 sampled pixels (one every 113 pixels). Each parenthesized operation here rounds to float32. This motivated preserving the rounded B and A+B in the translator and leaving the scalar product available to the following operation. The production code uses expression shapes and lanes and applies to presets loaded through the normal importer.

## Ordinary playback

The generated-stage comparison covered all 541 renderable originals with matching source hashes. Five shader programs changed. All five originals were replayed through frames 1, 30, 60, 90 and 120. Two passed all five checkpoints. Three still diverged. Every checkpoint retained its previous classification. [Affected originals](affected.json) · [Checkpoint summary](checkpoint-summary.json) · [Corpus ledger](corpus.json)

| Pastel Primer frame | Pixels outside tolerance before | After | Mean absolute RGB error before → after |
| ---: | ---: | ---: | ---: |
| 1 | 0% | 0% | 0 → 0 |
| 30 | 43.69% | 18.37% | 14.98 → 5.82 |
| 60 | 58.53% | 59.33% | 30.11 → 29.76 |
| 90 | 57.22% | 64.54% | 17.99 → 19.92 |
| 120 | 39.70% | 41.62% | 13.37 → 12.24 |

## Repeat the warp regression

From the repository root, run `bun run build` and start `bun run preview --host 127.0.0.1 --port 48989`. With hardware Chrome on the reference machine, run the command below. The verifier checks the preset's SHA-256, uploads it through the playground, manually advances playback, and reads the ordinary warp target after the GPU draws it. The prior renderer fails on frame 4. The corrected renderer passes frames 2–5. These exact hashes describe the reference device and browser. [Verification script](verify.ts)

```sh
bun verification/classic/pastel-warp-address/verify.ts "/path/to/ORB - Pastel Primer.milk" http://127.0.0.1:48989
```
