# Low-quality noise texture

Widmo supports the built-in `sampler_noise_lq`, its point-wrapped variant `sampler_pw_noise_lq`, and `texsize_noise_lq` in warp and composite shaders. A dimensions-only shader can read `(256, 256, 1/256, 1/256)` without allocating the texture.

## Texture and sampling evidence

The pinned native projectM 4.1.3 generator normally uses a wall-clock seed. The verification build sets its low-quality 2D noise seed to 1. On an M4 Pro, a native preset rendered the RGB texels in image columns 0–255 and their alpha in columns 256–511. Reassembling the first 256 rows reproduced all 262,144 bytes of Widmo's independently generated RGBA buffer. Its SHA-256 is `95cfd8dd4087e87812f37306d0782809c53abfa76d67b477099eb6c5af67882f`. [Texel readout preset](../../fixtures/noise-lq-texels.milk)

A second fixture samples wrapped, fractional coordinates with both filters. Two fresh native processes produced identical captures at all five checkpoints. Hardware Chrome compared the fixture with those captures at 640 × 400, DPR 1. Mean absolute RGB error was 0.1251 levels out of 255; no pixel exceeded the 16-level threshold. [Fractional sampling preset](../../fixtures/noise-lq.milk) · [Measurements and native frame hashes](control.json)

An earlier run used the offset `float2(-0.25,0.125)`, which places the point samples directly on texel boundaries. At those coordinates 65.45% of pixels exceeded the threshold. The mean errors in red and alpha (both linearly sampled) were each below 0.001 levels; the point-sampled green channel differed by 63.66 levels on average. Every point-sampled green value in both captures came from one of the four texels adjacent to the boundary. The two renderers selected different neighbors across the image. Exact-boundary behavior remains open. Both measurements are retained.

## Original presets

All 44 originals that previously stopped at the low-quality noise sampler or its dimensions advanced to another import diagnostic. Of those, 37 now reach the per-frame random vector `rand_frame`, three reach medium-quality noise, two reach `aspect`, and two reach `lum`. None of these 44 yet renders as an unmodified preset. The starting collection and file hashes are recorded in the [preceding baseline](../component-writes/corpus.json).

The full 552-file importer scan was followed by fresh hardware browser runs for all 177 accepted originals, against the preceding native reference captures for the same file hashes. Every original retained its preceding outcome: **98 five-checkpoint matches, 75 visual differences, four GPU preparation failures and 375 import errors**. The new native process and seed were used separately for the two noise fixtures. [Per-file diagnostics and checkpoint measurements](corpus.json)

All 13 workspace tasks passed, including 260 unit tests and 19 hardware browser tests. The lifecycle fixture loads a noise texture in warp and composite, observes a single live sampled texture in addition to the two history targets, replaces the preset and confirms all textures are released on close.

## Reproduce

Use the pinned upstream crate and collection from the [collection instructions](../RESULTS.md#reproduce-the-collection-run-on-macos). Rebuild the native comparator with this revision's instrumentation before capturing a noise fixture. The normal playground GPU suite includes the fractional noise comparison and tests shared texture disposal. Run a fresh collection comparison with:

```sh
python3 verification/native/batch.py "$work/presets" "$native" "$work/noise-comparison" \
  --baseline verification/classic/component-writes/corpus.json --full
```
