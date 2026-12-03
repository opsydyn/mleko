# ORB feedback alpha traceback

The first differing draw in all four originals is the fill of custom shape 0 on frame 1. The warped attachments match in all four channels. Immediately after the fill, RGB still agrees, while native alpha is 255 and Widmo alpha is 0 across all 256,000 pixels. A textured shape samples that alpha on the following frame.

In the shipping build at `9211854`, all four first fail the displayed-image criteria at frame 2. In the diagnostic build, changing only the attachment alpha blend factors makes frame 2 pass for all four and reduces the error at frame 30 in every preset. The numbers below are mean absolute RGB error in 8-bit levels, measured against native projectM on the M4 Pro.

| Original | Frame 2, baseline → control | Frame 30, baseline → control | Passing frames with alpha control |
| --- | ---: | ---: | ---: |
| Dark Omen | 11.055 → 0.037 | 23.480 → 4.894 | 3/30 |
| Lava Lamp | 3.428 → 0.004 | 6.735 → 0.523 | 30/30 |
| Magma Pool | 12.525 → 0.020 | 16.044 → 4.480 | 2/30 |
| Temporal Rift | 5.375 → 0.006 | 12.559 → 2.386 | 29/30 |

Each original passed only frame 1 of 30 on baseline. All four native and browser sequences used the pinned original bytes and synthetic stereo input. Measurements at 1 and 30 reproduced the earlier ledger exactly. A vertical texture-coordinate flip left every frame-2 comparison outside tolerance. [All baseline draws and 120 displayed frames](observations.json) · [Both experimental controls](controls.json)

## What each capture measures

Native projectM uses `glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA)` for ordinary custom shapes. Those factors affect alpha as well as RGB. The WebGPU graph uses the same color factors but replaces attachment alpha with the incoming fragment alpha. Frame 1 makes the consequence observable when a textured shape samples empty history. The control applies projectM’s alpha factors to over and additive blending. Its scope includes the other blended draws in the replay. [Exact experimental change](alpha-control.patch)

For Dark Omen and Lava Lamp, the first frame-1 RGB difference occurs on the shape 2 outline, with 172 pixels differing by at most five levels in each preset. In Magma Pool and Temporal Rift, the pre-composite RGB agrees exactly and the first RGB difference appears in the displayed composite. All four have small warp differences on frame 2. Immediately after the first textured fill, the number of pixels exceeding 16 levels grows to 30,289, 12,778, 27,719 and 61,585 respectively. The alpha control establishes a common contributor to the frame-2 failure. The remaining later differences need separate tracing.

The compatibility ledger retains its existing 178 matched, 160 divergent and 214 import errors. This investigation tested a candidate over 30 frames in four originals. Qualifying a production change requires an alpha-sensitive regression and replays of affected presets through all five checkpoints.

## Reproduction

Use disposable checkouts of Widmo at `9211854` and its checksum-pinned projectM verification source. Apply `native.py` to the seeded libprojectM tree after the normal `verification/native/instrument.py` step, then build and link the reference as in `verification/native/build.sh`. The native runner may stop after frame 30. For each preset, launch a fresh process at each selected frame. The probe assumes the two waveform line strips and single-instance custom shapes present in these four originals.

```sh
for name in 'Dark Omen' 'Lava Lamp' 'Magma Pool' 'Temporal Rift'; do
  dir="$ORB_TRACE/$name"
  mkdir -p "$dir/native1" "$dir/native2"
  for frame in 1 2; do
    ORB_FRAME="$frame" WIDMO_ORB_DRAWS="$dir/native$frame" WIDMO_TRACE="$dir/native$frame/signals.f32" \
      WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" WIDMO_ALL_FRAMES=1 \
      "$reference" "$ORB_PRESETS/ORB - $name.milk" "$dir"
  done
done
evidence=verification/classic/orb-first-draw
git apply "$evidence/browser.patch"
cp "$evidence/orb.spec.js" apps/playground/browser/
bun run build
for frame in 1 2; do
  ORB_FRAME="$frame" bunx playwright test -c apps/playground/playwright.config.ts orb.spec.js
done
node "$evidence/measure.mjs" "$ORB_TRACE" "$ORB_PRESETS"
```

Export `ORB_TRACE` and `ORB_PRESETS` before running the browser harness. For the alpha control, use a separate output directory containing the same native PPM files, apply `alpha-control.patch`, rebuild and replay. For the orientation control, restore baseline blend factors and change only the textured-shape sampler coordinate from `v.uv` to `vec2f(v.uv.x,1.-v.uv.y)`. The Playwright assertions check capture completeness and hardware use. The stored per-frame metrics determine visual acceptance.
