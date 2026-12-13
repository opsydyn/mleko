# High-quality 2D noise

The scan verified all 552 pinned source hashes. It cleared 15 first diagnostics for `sampler_noise_hq` and four for `texsize_noise_hq`. Five originals now render in hardware Chrome on the M4 Pro. Seventeen of their 25 checkpoints meet the projectM 4.1.3 tolerances at 640 × 400. Fourteen originals expose further import diagnostics, including three that require multiple named images in one shader. The 364 previously importable originals emit byte-identical stage shaders and retain their earlier replay measurements. The new corpus totals are **237 matched, 132 divergent and 183 import errors**. [Every changed original](cohort.json) · [Full parity ledger](corpus.json)

| Newly admitted original | Passing frames | Divergent frames |
| --- | --- | --- |
| Goody – Aurora Totalis | 1, 30, 60, 90 | 120 |
| Goody – Ego Decontructor | 1 | 30, 60, 90, 120 |
| Goody – Need – Desire remix | 1, 30, 60, 90 | 120 |
| Goody – Need – Transcendance remix | 1, 30, 60, 90 | 120 |
| Goody – Need | 1, 30, 60, 90 | 120 |

## Native texture and sampler controls

The comparison build pins seed 1 for the 256 × 256 HQ generator. Upstream normally uses a wall-clock seed. Mleko independently constructs the packed channels, shuffles each row and interpolates the eight-texel lattice horizontally and vertically. Reading RGB and alpha through the native preset reconstructed all 262,144 RGBA bytes. The SHA-256 was `b6caccd03c2d467a8a17c4cc26b84a98cb46dac6b7652b73557d493eb7c68d2d`. [Texel readout](../../fixtures/noise-hq-texels.milk) · [Byte verifier](../../native/verify-hq-texels.ts)

The sampler fixture uses negative and above-one coordinates with fractional texel offsets. It places a linear red sample, a nearest green sample and a linear alpha sample in the output RGB. The browser’s per-channel mean absolute differences at frame 30 were 0.030, 0 and 0.029 levels. Swapping both native filters raised these to 4.08, 4.03 and 3.93. Keeping the filters and changing both native samplers to clamp raised them to 67.12, 55.60 and 73.26. Two fresh native captures produced identical images at all five checkpoints. This fixture qualifies off-boundary samples. [Sampler fixture](../../fixtures/noise-hq.milk) · [Native frame 30](30.png)

The initial *Ego Decontructor* replay stopped at GPU preparation on a scalar texture coordinate. A controlled native comparison showed that an implicit coordinate p gives exactly the same images as float2(p,p) at all five checkpoints. Substituting float2(p,0) changed the image. Mleko now expands a scalar to both lanes at two-dimensional sampling calls. The original renders through all five checkpoints. Its remaining visual divergence has yet to be traced. [Scalar coordinate fixture](../../fixtures/scalar-noise-coordinates.milk) · [Native frame 30](scalar-coordinates/30.png) · [Verification record](checks.json)

Strict type checking, lint, formatting, dead-code analysis and the production build passed. All 406 unit tests and 67 hardware suite checks passed with zero hardware skips or retries. The separate original comparison completed all 25 measurements and reported the five visual divergences.

## Reproduction

Build the reference with this revision’s instrumentation. Run the capture command in a fresh directory, then pass the first fixture’s frame 1 PNG from the emitted manifest to the verifier. For the filter controls, replace the two sampler names in the fractional fixture with their opposite filter variants, or use FC and PC in place of the default and PW. Keep the coordinates fixed. The original replay exits nonzero when measured visual differences remain.

```sh
bash verification/native/build.sh "$nativeControlDirectory"
MLEKO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$reference" \
  verification/fixtures/noise-hq-texels.milk verification/fixtures/noise-hq.milk \
  verification/fixtures/scalar-noise-coordinates.milk
bun verification/native/verify-hq-texels.ts "$texelCapture/1.png"
bun run test
bun run gpu
python3 verification/native/batch.py "$presets" "$reference" "$newOutput" \
  --baseline verification/classic/custom-blur-ranges/corpus.json \
  --select 'Undeclared texture sampler sampler_noise_hq$'
```
