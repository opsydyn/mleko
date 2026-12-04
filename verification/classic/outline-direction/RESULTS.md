# Reversing the nine held-out outline segments

Traversal direction did not explain any of the nine outstanding axis errors. On the Apple M4 Pro, projectM 4.1.3 returned identical RGBA bytes for the forward and reversed segments across the entire 640 × 400 attachment. Each line had exactly one forced WebGPU axis that kept every pre-blend alpha sample within 16 levels of native, and the same axis won in both directions.

| Original sheet / tile | Staged rule | Axis consistent with native in both directions | Staged peak alpha error, forward / reverse |
| --- | --- | --- | ---: |
| 515 / 24 | Horizontal | Vertical | 176 / 176 |
| 515 / 37 | Vertical | Horizontal | 53 / 53 |
| 515 / 235 | Vertical | Horizontal | 100 / 100 |
| 517 / 238 | Vertical | Horizontal | 66 / 66 |
| 519 / 227 | Vertical | Horizontal | 130 / 130 |
| 521 / 170 | Vertical | Horizontal | 148 / 148 |
| 523 / 51 | Vertical | Horizontal | 250 / 250 |
| 523 / 123 | Vertical | Horizontal | 177 / 177 |
| 525 / 29 | Horizontal | Vertical | 165 / 165 |

The fixtures exchange the original float32 endpoint pairs directly. The native runner draws each segment in its original tile with the same projection, line width, smoothing and unit source alpha. It captures forward, reversed, reversed again and forward again. All four native attachments shared one SHA-256 digest. The nine forward RGBA tiles matched the preceding experiment’s original full atlases byte-for-byte. Hardware Chrome used the same positions and tested production, both forced axes and the viewport-rounding candidates over transparent backgrounds. On tile 227, reversing the WebGPU line changed small rounding errors within the tile; the compatible axis retained a peak error of one. [Per-direction measurements and digests](measurements.json)

All nine failures came from the half-grid-focused placement sheets in the [preceding study](../outline-axis-transitions/RESULTS.md). A discriminating follow-up would hold one endpoint fixed and move only the other through a single half-grid boundary, then exchange which endpoint moves. Score both forced axes at each step and compare native switch positions with the two predicted endpoint rounding thresholds. The present result is limited to these nine segments and reference configuration.

Production qualification remains **431 matches, 54 visual divergences and 67 import failures**. This diagnostic supplies no renderer change requiring a corpus replay.

## Reproduction

Use the native reference and WebGPU probe from the [translation study](../outline-axis-transitions/RESULTS.md#reproduction), including its predecessor’s native sheet patch. From a disposable Widmo checkout at 4736a2f with this study available, set OUTLINE_STUDY to a fresh absolute scratch directory and EDGE_PRESET to the original girlie affairs preset.

```sh
study=verification/classic/outline-direction
parent=verification/classic/outline-axis-transitions
python3 "$study/fixtures.py" "$OUTLINE_STUDY"
mkdir -p "$OUTLINE_STUDY/native"
OUTLINE_SWEEP="$OUTLINE_STUDY/vertices.bin" ORB_FRAME=30 WIDMO_ORB_DRAWS="$OUTLINE_STUDY/native" WIDMO_TRACE="$OUTLINE_STUDY/native/signals" WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" "$reference" "$EDGE_PRESET" "$OUTLINE_STUDY/native"
cp "$parent/sweep.spec.js.in" apps/playground/browser/outline-direction.spec.js
export OUTLINE_STUDY
bun run build
bunx playwright test -c apps/playground/playwright.config.ts outline-direction
python3 "$parent/readback.py" "$OUTLINE_STUDY"
python3 "$study/compare.py" "$OUTLINE_STUDY" > "$OUTLINE_STUDY/results.json"
cmp "$OUTLINE_STUDY/results.json" "$study/measurements.json"
```

Pass the previous translation run’s native directory as the optional second argument to compare.py to verify the original forward tiles as well.
