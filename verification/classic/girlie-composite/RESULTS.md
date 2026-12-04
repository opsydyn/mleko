# Girlie affairs composite inputs

At frame 60 of *martin – girlie affairs*, the main and first blur textures both carry an accumulated error into the composite. Substituting the native warp before Widmo builds either texture removed every displayed pixel outside tolerance. Ordinary production playback still fails frame 60.

| Native input substituted on frame 60 | Mean absolute RGB error | Pixels over 16 | Share of image |
| --- | ---: | ---: | ---: |
| None | 4.76438 | 51,280 | 20.03125% |
| Main only | 2.38477 | 7,406 | 2.89297% |
| Blur only | 2.51063 | 9,822 | 3.83672% |
| Main and blur | 0.01370 | 0 | 0% |
| Warp before feedback, blur and overlays | 0.01370 | 0 | 0% |

The two composite inputs were read directly from the bound native textures immediately before the final draw. Main measured 640 × 400 and blur measured 160 × 100. Each substitution was read back and byte-checked. The instrumented native display matched the earlier native capture byte-for-byte. The browser used hardware Chrome on an Apple M4 Pro, the synthetic audio fixture, manual stepping from reset and the original preset at revision e03b83e. All five comparisons scored foreground precision and recall of 1. [Measurements and capture hashes](measurements.json) · [Ordinary Widmo](widmo-60.png) · [Native projectM](projectm-60.png)

On the ordinary frame the main texture had eight RGB outlier pixels and the blur texture had zero. The composite samples both textures at seven rotated coordinates, takes channel maxima and uses luminance to position bright dots. Its output amplifies small input differences. With native warp supplied upstream, the main attachment matched every byte. Across 48,000 blur RGB channels one differed by one level. The final display still had small within-tolerance differences. The warp control reverses the native top-down rows to match the raw GPU target that Widmo subsequently flips into history.

The uninstrumented renderer reproduced all five existing scores exactly. Frames 1, 30, 90 and 120 passed. The production ledger retains 431 matches, 54 visual divergences and 67 import failures. The first two outliers with matched incoming history appeared in frame 2’s motion-vector draw. A useful next control is to compare the native and Widmo segments over that same background, with identical endpoints, to distinguish placement from line coverage. Its contribution to the accumulated frame-60 error remains unmeasured. [Consecutive draw comparisons](../warp-domain/prior-60-frames.jsonl.gz) · [Production ledger](../warp-domain/corpus.json)

## Reproduction

Use a disposable checkout of Widmo 5d3055f and the [pinned seeded projectM build](../RESULTS.md#reproduce-the-collection-run-on-macos). Apply the [single-frame native attachment patch](../one-checkpoint/native.patch) and [composite texture patch](native.patch) to the native source before building. Set GIRLIE_PRESET to the original file and GIRLIE_CONTROL to an empty absolute output directory. The native runner emits the existing initialization and readback GL 500 messages. Confirm the native frame-60 PPM matches the ordinary reference and the captured texture hashes match measurements.json.

```sh
export ORB_FRAME=60 WIDMO_ORB_DRAWS="$GIRLIE_CONTROL" WIDMO_TRACE="$GIRLIE_CONTROL/signals"
export WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets"
"$reference" "$GIRLIE_PRESET" "$GIRLIE_CONTROL"
study=verification/classic/girlie-composite
git apply "$study/browser.patch"
cp "$study/control.spec.js.in" apps/playground/browser/girlie-control.spec.js
export GIRLIE_REFERENCE="$PWD/$study/projectm-60.png" GIRLIE_EXPECTED="$PWD/$study/measurements.json"
bun run build
bunx playwright test -c apps/playground/playwright.config.ts girlie-control
```

Five hardware controls reproduced all retained display scores on a second run. The ordinary replay used the uninstrumented build and the production comparator at the standard five checkpoints.
