# Following six composite pixels back through feedback

At frame 60, substituting native previous-frame feedback alone brought five of the six pixels to their exact projectM values and the sixth within one channel level. Replacing only the blur texture left all six unchanged. For each of frames 1 through 59, a fresh hardware run replaced just that frame's post-overlay history and continued normally to frame 60. Two pixels first reached native tolerance on frame 43, another two on frame 52, one on frame 57 and one on frame 58. At those onsets, five final RGB triples matched exactly and (342, 176) differed by one red level. [Six coordinates, every intervention and RGB results](six-pixel-interventions.json)

A second set of runs replaced smaller subsets of unequal texels on each onset frame. The browser read each upload back and compared its bytes before continuing. Replacing just the following red bytes gave the same six final RGB readings as replacing the entire indicated stage for that frame.

| Frame | Texture | Texels (x, y) | Mleko red → projectM red | Corrected output pixels on frame 60 |
| ---: | --- | --- | --- | --- |
| 43 | Warp before overlays | (305, 66) | 49 → 48 | (298, 203), (296, 204) |
| 52 | Post-overlay | (556, 4) | 53 → 52 | (342, 176), (343, 177) |
| 57 | Post-overlay | (564–566, 12) | 87 → 88 | (344, 180) |
| 58 | Post-overlay | (584–585, 13) | 133 → 132 | (346, 183) |

The mesh-row precision control changed when Mleko rounded its Y vertex value. Enabling native rounding on frame 43 alone produced red 48 at (305, 66) and reproduced both native output pixels exactly. Enabling native rounding on every frame except frame 43 produced red 49 and left both output discrepancies intact. These two runs had no texture uploads. At the other three onsets the native and browser RGB values agree immediately after shape fill. The red differences appear immediately after drawing the shape outline. The basic wave leaves those six source texels' RGB values intact. [Per-draw RGB and alpha readings](six-pixel-interventions.json)

## Reproduction

Use the original preset, fixed synthetic audio, manual clock, 640 × 400 resolution and native output directories from this verification. Use a disposable checkout at `5eaf661`. Apply the two patches in the order below. The second adds four frame-43 rounding modes and identifies this preset's fill, outline and wave passes. Each readback uses top-row-first RGBA8 bytes.

```sh
git apply "$evidence_root/tiling-the-tube/browser.patch"
git apply "$evidence_root/tiling-six-pixels/browser.patch"
bun run build
export MLEKO_STAGE_PRESET="$presets/Milkdrop-Original/martin - tiling the tube.milk"
export MLEKO_NATIVE_DIR="$native_stage_directory"
export MLEKO_WARP_REFERENCE="$native_raw_warp_directory"
export MLEKO_HISTORY_OUT="$work/browser-history"
config=apps/playground/playwright.config.ts
MLEKO_MODES=normal,warpInputs,feedback,prior,warp,overlay,blur,composite,rawComposite \
  bunx playwright test -c "$config" tube.spec.ts --output "$work/stages"
bunx playwright test -c "$config" -g 'sequential natural layers' --output "$work/natural"
MLEKO_REPLACE_FRAMES=$(seq -s , 1 59) MLEKO_REPLACE_STAGES=overlay \
  bunx playwright test -c "$config" -g 'single overlay frame' --output "$work/temporal"
MLEKO_REPLACE_FRAMES=43,52,56,57,58 MLEKO_REPLACE_STAGES=feedback,prior1,warp \
  bunx playwright test -c "$config" -g 'single .* frame' --output "$work/onsets"
bunx playwright test -c "$config" -g 'isolate texels|mesh row only|overlay draws' --output "$work/texels"
```

The natural-history run supplies the unchanged WebGPU bytes for the subset experiments. The single-stage runs replace one full texture each, then advance to frame 60. The texel tests preserve all other browser bytes and replay the selected red changes alone. The `singlePostOverlayFrameSweep` field groups adjacent experiments only when all six final RGB triples are identical.
