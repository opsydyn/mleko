# Tracing frame 39 through feedback

All 141 pixels outside the per-channel tolerance came from three earlier red bytes in the warp texture. Replacing previous-frame feedback at frame 39 restored all 141. Replacing prior blur alone restored zero. With native main and blur supplied to the composite, the maximum screen difference was 11. The browser used the actual original, manual clock, synthetic audio and Apple M4 Pro hardware at 640 × 400. Every texture substitution had a byte-for-byte GPU readback before playback continued. [Original coordinates, image metrics and per-stage controls](browser-causality.json)

## Temporal and draw controls

Thirty-eight new playback runs each replaced one preceding frame's entire post-overlay texture with projectM's. Three boundaries emerged. At each boundary, injecting the matching prior feedback and blur still left that frame's newly introduced differences. Replacing the warp output restored them. Replacing at the later fill, shape outline, complete basic waveform or final overlay gave the same result. The basic-wave capture follows both mode-7 waveform channels. [Individual replay results](browser-causality.json)

| Onset frame | Warp texel (x, y) | Baseline → native red | Restored frame-39 pixels when changing only this byte |
| ---: | --- | ---: | ---: |
| 19 | (583, 156) | 175 → 176 | 3 at (493–495, 105) |
| 23 | (74, 156) | 23 → 22 | 137 |
| 33 | (56, 201) | 20 → 19 | 1 at (428, 248) |

On matched incoming textures, the whole warp image had 36, 35 and 44 unequal RGB texels at those onsets respectively. Each differed by one red level. The three single-byte interventions above ran on ordinary history and together account for all 141 distinct final positions. [Native feedback and stage identity](NATIVE.md) · [Per-texel values and independent sweeps](browser-causality.json)

## Interpolation and filtering

At frame 19 the three X coordinates projectM supplied at the contributing triangle's vertices already agreed with Mleko. Supplying all 825 native transformed vertices or just those three still produced red 175. Supplying the actual native **interpolated X** at (583, 156) produced red 176 and restored all three frame-39 pixels. Replacing interpolated Y alone left 175. Substituting the primary sample's X also restored 176. Fused multiply-add, explicit rounding of the displacement product and reassociating its factors all preserved the baseline. A separate diagnostic pass bitcasts each shader float to four exact bytes before readback. The corresponding ordinary passes retain the original color output. [Lane substitutions and exact float readings](fragment-observations.json) · [Native vertex outputs](warp-vertices.json)

| Frame | Native and corrected mesh UV | Native and corrected primary sample UV | Filtered red in byte levels | Stored red, baseline → corrected / native |
| ---: | --- | --- | ---: | --- |
| 19 | (0.908446550, 0.393552303) | (0.911679029, 0.390872717) | 178.68749 | 175 → 176 / 176 |
| 23 | (0.120893091, 0.393599421) | (0.123655111, 0.390913069) | 23.93750 | 23 → 22 / 22 |
| 33 | (0.093113579, 0.504970610) | (0.089921035, 0.506215692) | 20.93750 | 20 → 19 / 19 |

The selected renderer computes the vertex transforms around the native warp center, rasterizes the warp into a vertically inverted attachment, then transfers each texel into history using a vertically reflected integer row index. Each pair of mesh and primary sampling coordinates is bit-exact with the native float32 capture at these three locations. The same portable probe recaptured 175, 23 and 20 on the baseline. [Native and hardware float32 observations](fragment-observations.json)

## Model selection and ordinary playback

As a control, the baseline drew into an extra scratch texture and copied each row to the same row in history. It reproduced all ten ordinary baseline checkpoints. Reversing the raster and restoring row order by itself produced the three native source red bytes but left 83 screen outliers on frame 39. It restored 88 previously failing positions, retained 53 and introduced 30. The combination with centered vertex arithmetic produced zero frame-39 outliers and maximum channel error 13. Frames 60 and 69 also had zero outliers. [Raster controls and full replay](raster-models.json)

The first-corner UV anchor was rejected. It restored 140 of 141 frame-39 outliers but left one at (428, 248), with source red 20 at frame 33. The alternative explicit affine and barycentric models on the baseline mesh left two or three outliers after snapping grid positions to 1/256 pixel. The corresponding unsnapped forms left 368–370. A GPU vertex-transform prototype left two. [Model ablations](fragment-observations.json)

The selected model increased the number of frames with no channel error above 16 from 10 to 39 of 120 and reduced the cumulative over-threshold pixel count from 969 to 510. **Frame 120 regressed from 41 to 92 over-threshold pixels**, with maximum channel difference 122 in both cases. The independent `Flexi - mindblob 2.0` control passed all five ordinary corpus checkpoints with the selected model. Its frame-120 mean RGB error rose from 0.774035 to 0.854004, and its above-16 pixel fraction rose from 0.014742 to 0.016754. [Per-frame comparisons](raster-models.json)

## Reproduction

Set `evidence` to this directory, `work` to an absolute writable directory and `MLEKO_STAGE_PRESET` to the original file. Set `MLEKO_NATIVE_DIR` to the directory of `N.ppm` and the top-row-first `N-{feedback,prior1,warp,fill,shapes,basic,overlay,blur1}.rgba` from the native capture. Begin with a disposable copy of `184c5a148aedb66a71316919dfd7d6821d0d5fe1` for the baseline. Repeat on the corrected revision to read the shared shader's float values. The probe adapts to the added row-restoration stage. All case coordinates and texture readbacks stay top-row-first, including when the warp raster itself is vertically inverted. The first two patches provide the command-encoder readbacks. The Python probe then adds controls for the original shader and per-frame vertex data to that disposable checkout. [Native capture procedure](NATIVE.md)

```sh
git apply "$evidence/../tiling-the-tube/browser.patch"
git apply "$evidence/stage-readback.patch"
python3 "$evidence/fragment-controls.py" "$PWD"
cp "$evidence/causal.spec.js" apps/playground/browser/
bun install --frozen-lockfile
bun run build
export MLEKO_TRACE_WORK="$work"
export MLEKO_BATCH=stages
config=apps/playground/playwright.config.ts
bunx playwright test -c "$config" causal.spec.js -g 'natural' --output "$work/capture-tests"

export MLEKO_CASE_FILE="$evidence/frame39-cases.json"
bunx playwright test -c "$config" causal.spec.js -g 'isolate' --output "$work/stage-tests"
python3 "$evidence/fragment-cases.py" "$work/fragment-cases.json" "$native_vertex_capture"
export MLEKO_CASE_FILE="$work/fragment-cases.json" MLEKO_BATCH=fragment
bunx playwright test -c "$config" causal.spec.js -g 'isolate' --output "$work/fragment-tests"
```

The optional final argument to `fragment-cases.py` supplies native `N-triangle-output.f32` files for full-grid replacements. Omitting it still runs the three-corner controls. The browser writes stage textures to `$work/browser-history`, final metrics and optional stage readbacks to `$work/$MLEKO_BATCH`. The debug readbacks encode one little-endian float32 in four RGBA bytes at the selected (x, y). For example, `normal-19-debug1-warp.rgba` holds mesh X at byte offset `4 * (156 * 640 + 583)`. Debug indices 1–6 select mesh X, mesh Y, sample X, sample Y, filtered red and decayed red.
