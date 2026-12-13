# Native border history on blur allocation

The production border shader now honors the existing history visibility flag. The legacy preset computes the flag from the rounded size of the first blur framebuffer. A canvas resize that preserves those dimensions leaves border drawing enabled, matching the native control. This uses existing frame storage with no extra rendering pass.

Acid Angel meets all four existing image thresholds on **103 of 120 consecutive frames**, up from [73](../warp-unit-zero/sequence.json). All 120 pass the mean absolute RGB limit. The largest mean error is 1.485 levels at frame 87, where 3.689% of pixels exceed 16 levels, above the 3% limit. Frames 47 and 48 now have 0.546% and 0.726% of pixels above 16, respectively. Their mean errors are 0.209 and 0.253, reproducing the [single-frame substitution](../acid-angel-startup/RESULTS.md) without a texture injection. [Every frame](sequence.json) · [Corrected frame 47](mleko-47.png)

Eleven frames fail foreground precision (4–8, 11, 63, 64, 70, 72 and 75). Frames 5 and 7 also fail recall. Six further frames exceed the changed-pixel limit (76, 77, 86–88 and 90). Inspect the [custom waveform](../acid-angel-early/RESULTS.md) on the early frames with native vertices and matched warp input to distinguish a geometry discrepancy from line rasterization.

## Resize control

The [fixture](../../fixtures/border-allocation.milk) draws a half-alpha red border and samples feedback. The composite references blur at zero weight so the preset requests the blur target while displaying the main texture. Removing the blur expression gives the no-blur control. This table records final native corner red intensity over six successive draws. Green and blue remained zero.

| Width (height 400) | 640 | 640 | 512 | 512 | 513 | 513 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Blur enabled | 0 | 128 | 0 | 128 | 128 | 191 |
| Blur disabled | 128 | 191 | 128 | 191 | 128 | 191 |

Before the fix, hardware Chrome failed the blur control at frames 2, 4 and 5 and passed the no-blur control. After the fix both controls matched on every draw. The native comparison and browser suite ran locally on Apple M4 Pro. The standard native harness reported GL 0x500 at startup and before the first default-framebuffer readback, as in the earlier diagnostics.

## Reproduction

- Follow the [pinned native build](../../native/build.sh) and use the [previous sequence procedure](../warp-unit-zero/RESULTS.md#reproduce) with the original Acid Angel preset, deterministic audio, 640 × 400 and all 120 checkpoints. The browser case reports failure while any frame misses a threshold and preserves the per-frame metrics.
- For the native resize control, apply [resize.patch](resize.patch) to the reference executable's source in an isolated checkout, rebuild the executable, and set MLEKO_ALL_FRAMES=1. Run the fixture and a copy with the literal expression ` + 0.0*GetBlur1(uv)` removed in separate processes with separate output directories. Read the first RGB triplet of each PPM. The patched loop produces six images even though the original harness prints a fixed 120-frame completion message.
- Run `bun run build` and `bunx playwright test -c apps/playground/playwright.config.ts -g 'matches native border history'` to check both retained controls on a hardware adapter.

The [matched-vertex waveform experiment](../acid-angel-wave/RESULTS.md) isolates the source of the early custom-line differences.
