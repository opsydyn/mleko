# Near-diagonal outline axis sweep

The 1/256-pixel rule cleared all four known outline outliers in *girlie affairs* at frame 30. It failed the independent rotation check. Three held-out segments had a pixel more than 16 alpha levels from projectM even though the other axis kept the entire segment within tolerance. The production shader and corpus ledger retain their previous qualification.

## Calibration and rotation check

The native probe ran inside projectM 4.1.3's custom-shape outline draw on the Apple M4 Pro. It used the native projection, smooth one-pixel GL_LINES, unit alpha and an unblended transparent RGBA8 target at 640 × 400. Each segment had its own 32 × 32 tile, with a clear margin. WebGPU drew the same projected float32 endpoints using the production outline shader. Two controls forced horizontal or vertical extrusion independently while preserving the shader’s coverage calculation. All 19 native alpha sheets repeated byte-for-byte.

The calibration set varied slope sign, traversal direction, length, displacement from the diagonal and both endpoint phases. We scored 50 combinations of endpoint arithmetic, grid precision and tie handling. Selection minimized the number of pixels over 16 levels, followed by summed absolute error and peak error. Equal scores used enumeration order. Nearest and floor rounding to eight fractional bits, with horizontal winning ties, tied on calibration. Nearest rounding was selected before scoring the held-out rotations. The hardware WGSL candidate rounds both framebuffer endpoints to 1/256 pixel, compares the absolute snapped spans and uses the winning axis for extrusion. It retains the original unsnapped positions and coverage gradient.

Validation used edges of rotated regular hexagons in both traversal orders, with three separate radii, eight rotation offsets and nine fresh subpixel phases. The independent segment draws test axis choice and remove overlap between adjacent edges. The *girlie affairs* transfer check drew all six actual edges in order over the native fill, including overlaps.

| Pre-blend coverage measurement | Calibration | Held-out rotations |
| --- | ---: | ---: |
| Segments | 1,728 | 2,592 |
| Production pixels over 16 levels | 865 | 360 |
| Candidate WGSL pixels over 16 levels | 3 | 24 |
| Pixels over 16 using the better forced axis per segment | 2 | 18 |
| Segments where exactly one forced axis stayed within tolerance throughout | 1,647 | 2,510 |

Three held-out decisions account for six of the candidate’s 24 outliers. The remaining 18 occurred on ten segments where both forced axes produced an outlier. Axis selection alone cannot eliminate those residuals using this shader. CPU and WGSL predictions differ on a boundary case; the hardware numbers above come directly from WebGPU. [Scores for all rules](measurements.json) · [Native alpha sheets in fixture order](native-alpha.gz)

## Transfer and counterexamples

On the original frame-30 hexagon with Widmo’s own vertices, the candidate reduced four RGB outliers to zero and peak RGB error from 93 to one. That localized improvement did not carry across all held-out segments. At pixel (520, 265) of sheet 14, projectM and the production shader both returned alpha 150. The candidate returned zero; forcing the vertical axis reproduced 150. On sheet 9 the opposite axis was needed. [Original shape comparison](original.json) · [All three failing decisions and pixel values](counterexamples.json)

The conditional five-checkpoint corpus replay was not triggered. The production ledger still records **431 matches, 54 visual divergences and 67 import failures**. The next discriminating measurement is a small translation sweep around these three saved segments, preserving their exact lengths and slopes and recording both endpoints at each native coverage transition. A revised rule needs fresh held-out rotations.

## Reproduction

Use the pinned native setup in the [shape-0 study](../girlie-shape/RESULTS.md#reproduction) and apply [the native sweep patch](native.patch) directly on its fill-capture instrumentation. Use a disposable Widmo checkout at bd2a45c, a fresh absolute OUTLINE_STUDY path and the original *girlie affairs* preset at EDGE_PRESET. The native probe replaces shape 0’s outline at frame 30 to measure the sheets.

```sh
study=verification/classic/outline-axis-sweep
python3 "$study/fixtures.py" "$OUTLINE_STUDY"
mkdir -p "$OUTLINE_STUDY/native"
OUTLINE_SWEEP="$OUTLINE_STUDY/vertices.bin" ORB_FRAME=30 WIDMO_ORB_DRAWS="$OUTLINE_STUDY/native" WIDMO_TRACE="$OUTLINE_STUDY/native/signals" WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" "$reference" "$EDGE_PRESET" "$OUTLINE_STUDY/native"
cp "$study/sweep.spec.js.in" apps/playground/browser/outline-axis.spec.js
export OUTLINE_STUDY
bun run build
bunx playwright test -c apps/playground/playwright.config.ts outline-axis
python3 "$study/score.py" "$OUTLINE_STUDY" > "$OUTLINE_STUDY/scores.json"
cmp "$OUTLINE_STUDY/scores.json" "$study/measurements.json"
```

For the original transfer control, use the preceding [six-edge captures](../girlie-outline-edges/RESULTS.md#reproduction) as EDGE_ROOT. Copy that study’s edges.spec.js.in to apps/playground/browser/axis-original.spec.js and apply [the control patch](original.patch). Export EDGE_ROOT and EDGE_PRESET and run the axis-original Playwright case. The last blended frame for each model is recorded in EDGE_ROOT/web.json.
