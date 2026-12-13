# Browser outline measurements

At frame 60 of the original `martin - tiling the tube.milk`, four screen pixels exceeded the projectM reference by more than 16 RGB levels in at least one channel. Computing outline coverage from the pixel center and the two original line endpoints brought the count to zero. The largest channel error fell from 21 to 10. Mean absolute RGB error fell from 0.001659 to 0.001118 on the 0–255 scale. The browser ran Chrome on the Apple M4 Pro at 640 × 400 with the manual clock and synthetic audio. [Ordinary frame and model ablations](browser-observations.json)

## Feedback history

Each frame below introduces a one-level red error at the outline draw. The following basic waveform leaves these RGB values untouched. With direct distance active throughout the ordinary original, all RGB channels at the six onset texels agree with projectM.

| Frame | Source texels (x, y) | Baseline red | Direct and native red | Frame-60 pixels brought within tolerance when enabled only here |
| --- | --- | ---: | ---: | --- |
| 52 | (556, 4) | 53 | 52 | (342, 176), (343, 177) |
| 57 | (564–566, 12) | 87 | 88 | (344, 180) |
| 58 | (584–585, 13) | 133 | 132 | (346, 183) |

Enabling the change only on frame 58 also introduced a different outlier at (342, 177). Its Mleko RGB was (35, 55, 55) and projectM RGB was (51, 71, 72). Enabling direct distance on frames 52, 57 and 58 together or throughout produced zero outliers. The earlier isolated frame-2 control retains a one-level discrepancy on white and on the original red. [All temporal controls and sampled triples](browser-observations.json) · [Prior per-draw attribution](../tiling-six-pixels/overlay-attribution.json)

## Model selection

The baseline interpolates the cross-line offset across two rasterized triangles. The direct model passes a flat origin and unit normal for each segment. The fragment computes perpendicular distance from the pixel center to the original line. The thick variant applies the same per-copy offset to triangle geometry and the distance origin. Test controls separately rounded interpolated coverage, snapped the endpoints to a subpixel grid, rounded the color, and combined these choices with direct distance. Some quantizers passed this single original. In the independent background tests, direct distance missed 7 of 108 edge readings. Its 8-bit round and 256-step floor variants each missed 17. Native pre-blend float measurements also show subpixel phase dependence. [Background controls](MATRIX.md) · [Native floating-point coverage](float-coverage.json)

The independent axis-aligned phase sweep samples two adjacent rows of horizontal edges and two adjacent columns of vertical edges over 256 positions. Each cell records the number of red levels differing from the native byte and the sum of absolute RGB byte differences. Both models had maximum channel error 1 and total absolute RGB error 622 over the 1,024 sampled positions. [Phase preset](phase.milk) · [Per-channel counts and signed biases](browser-observations.json)

| Edge tap | Baseline red mismatches | Direct red mismatches | Baseline RGB sum | Direct RGB sum |
| --- | ---: | ---: | ---: | ---: |
| Horizontal row 0 | 128 | 64 | 310 | 156 |
| Horizontal row 1 | 0 | 63 | 1 | 154 |
| Vertical column 0 | 128 | 64 | 310 | 156 |
| Vertical column 1 | 1 | 64 | 1 | 156 |

## Rotated and thick holdouts

Two fixtures draw 64 four-sided shapes on a flat background. The angle varies by column and time, starting at 0.27 radians. Positions vary by instance. The thick fixture exercises all four one-pixel translated copies. Both models satisfy the ordinary corpus limits at frames 1, 30, 60, 90 and 120. At frame 60 the thin fixture's mean RGB error fell from 0.507443 to 0.507371 while the count above 16 rose from 3,544 to 3,549. The thick fixture's mean rose from 0.683659 to 0.683757 and its count rose from 4,348 to 4,349. Maximum channel differences up to 251 persist across the rotated fixtures. These controls establish the limits of the endpoint-distance model on diagonal and corner pixels. [Thin fixture](rotated-thin.milk) · [Thick fixture](rotated-thick.milk) · [All five checkpoints](rotated-holdout.json)

## Reproduce

Use a disposable checkout at `cfa322da3fa60efdcb6136793d54495f42028503`, the pre-change Mleko commit. Set `evidence` to this directory in the checkout containing the measurements, `native` to the ordinary pinned projectM capture executable and `work` to an absolute writable directory. Run these commands from the disposable checkout root. The first patch adds a top-row-first post-overlay readback. The second changes just the experimental shader constructor. Each mode runs its own feedback history. The experimental readback does not replace any rendered texture.

```sh
git apply "$evidence/../tiling-the-tube/browser.patch"
git apply "$evidence/browser-models.patch"
mkdir -p verification/classic/tiling-outlines "$work"
cp "$evidence/phase.milk" verification/classic/tiling-outlines/
cp "$evidence/outline-models.spec.js" "$evidence/rotated-holdout.spec.js" apps/playground/browser/
bun install --frozen-lockfile
bun run build

MLEKO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$native" \
  "$evidence/phase.milk" > "$work/phase.log"
phase_manifest=$(sed -n 's/^Native comparison manifest //p' "$work/phase.log")
export MLEKO_PHASE_PNG="$(dirname "$phase_manifest")/0/1.png"

MLEKO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$native" \
  "$evidence/rotated-thin.milk" "$evidence/rotated-thick.milk" > "$work/holdout.log"
export MLEKO_HOLDOUT=$(sed -n 's/^Native comparison manifest //p' "$work/holdout.log")
export MLEKO_STAGE_PRESET="$presets/Milkdrop-Original/martin - tiling the tube.milk"
config=apps/playground/playwright.config.ts

MLEKO_CANDIDATES=original,direct,direct+round8,direct+floor256 MLEKO_CHOICE=original,direct \
  bunx playwright test -c "$config" outline-models.spec.js rotated-holdout.spec.js \
  --output "$work/models"
MLEKO_CANDIDATES=direct MLEKO_ACTIVE='52;57;58;52,57,58' \
  bunx playwright test -c "$config" outline-models.spec.js -g 'outline direct only' \
  --output "$work/timing"
```

The hardware probe asserts the adapter reports no fallback. The browser writes per-case `metrics.json`, `colors.json` and `holdout.json`, together with PNGs. `screen.over` counts pixels with any absolute RGB difference greater than 16. `mae` averages absolute RGB byte differences over the full image. The two-patch order was checked against the specified Git commit. A second run of the retained direct-model scripts reproduced every saved ordinary frame-60 metric, stage RGB sample, phase summary and rotated holdout metric.
