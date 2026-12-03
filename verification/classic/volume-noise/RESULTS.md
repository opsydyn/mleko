# Seeded volume noise against projectM

All five ORB originals identified by the scoped-shader batch now render through frame 120. Acid Lamp meets all four comparison limits at every sampled frame. Across all 552 pinned originals, the batch admitted 25 presets. Nine matched and 16 diverged. Five additional files reached a different import diagnostic. The resulting ledger contains **178 matched, 160 divergent and 214 import errors**. [Every replay and diagnostic](cohort.json) · [Complete corpus](corpus.json)

| ORB original | Passing checkpoints | First failing checkpoint |
| --- | --- | --- |
| Acid Lamp | 1, 30, 60, 90, 120 | All passed |
| Dark Omen | 1 | 30 |
| Lava Lamp | 1 | 30 |
| Magma Pool | 1 | 30 |
| Temporal Rift | 1 | 30 |

Each new import ran on the M4 Pro in native projectM 4.1.3 and hardware Chrome at 640 × 400 with the same synthetic audio. Thresholds and the collection revision are in the [comparison protocol](../RESULTS.md). Stage WGSL was byte-identical for the 313 previous imports. Their measurements carry forward. The divergent presets still require draw-level diagnosis.

Both seeded native readbacks reproduced the shipped 131,072-byte volumes byte for byte. After aligning the control coordinates, both fixtures produced identical RGB output at all five checkpoints, including alpha sampled into the visible channels. Type checking, linting, formatting, dead-code checks, production build and 401 unit tests passed. All 60 hardware browser checks passed with zero skips or retries. [Hashes and fixture measurements](checks.json)

The initial control used `floor(uv_orig * texsize.xy)` to identify individual voxels. At screen pixel (10, 10), native selected voxel (11, 10, 0) and Widmo selected (10, 10, 0). Both values were present at those locations in the same RGBA volume. The sampling controls shift the lookup grid by a quarter pixel before flooring on both engines. This avoids unstable boundary selection while retaining texel-center, fractional and repeat-seam probes. Composite coordinate agreement at the original boundary remains open. [Initial control measurements](coordinate-boundary.json)

The strongest remaining import lead by first diagnostic is `tan` in 17 originals. The four divergent target ORBs share a first failing checkpoint at frame 30. Their first differing draws and causes remain unknown.

![Acid Lamp at frame 120 in hardware Chrome](acid-lamp-120.png)

## Reproduction

Build the seeded native reference. The optional readback writes the RGBA bytes of each uploaded volume during the build smoke test. Compare both outputs with the shipped assets.

```sh
WIDMO_VOLUME_OUTPUT="$volumeDir" bash verification/native/build.sh "$smokeDir"
cmp "$volumeDir/noisevol-lq.rgba" packages/widmo/assets/noisevol-lq.rgba
cmp "$volumeDir/noisevol-hq.rgba" packages/widmo/assets/noisevol-hq.rgba
python3 verification/native/batch.py "$presets" "$reference" "$newOutput" \
  --baseline verification/classic/shader-scopes/corpus.json --select 'Unsupported shader symbol tex3D'
WIDMO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$reference" verification/fixtures/volume-{lq,hq}.milk
bun run build
WIDMO_RGB_MASK=1 WIDMO_MILK_CORPUS="$fixtureManifest" bunx playwright test -c apps/playground/playwright.config.ts
```

The batch returns a nonzero comparison exit for recorded visual divergences. The ledger includes each measured frame.
