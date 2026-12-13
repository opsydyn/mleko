# Pleat control comparison

For the subsequent page migration, see the [Player, DJ and showcase comparison](LAYOUTS.md).

On 12 December 2026 the production build at `f460710` and the local Pleat build produced identical screenshots and measured control styles in all 15 comparisons. Both ran on localhost in Chrome 159.0.8154.58 on macOS, at device scale 1 with reduced motion. These are browser viewports, including an emulated forced-colours setting.

| Viewport                  | Resting buttons | Tab to each button | Drop hint | Pixels changed |
| ------------------------- | --------------: | -----------------: | --------: | -------------: |
| 1280 × 800                |               1 |                  3 |         1 |              0 |
| 390 × 844                 |               1 |                  3 |         1 |              0 |
| 960 × 640, forced colours |               1 |                  3 |         1 |              0 |

## Repeat the comparison

1. Build each checkout with `bun install --frozen-lockfile` and `bun run build`. Serve each build with `bun run preview`. Use a fresh Chrome context at each size and wait for **Ready** and the page fonts.
2. At `/?scene=triangle`, capture the viewport at rest and after each of three Tab presses. Check **Toggle mesh**, **Change palette** and **Close session** in order.
3. At `/?clock=manual`, drag a `.milk` file over the main canvas and capture the hint before dropping it. The [file test](../../apps/playground/browser/files.spec.ts) shows how to dispatch the drag in Playwright.
4. Compare decoded RGBA pixels at corresponding coordinates. For each button and the hint, compare bounding rectangles, type, colours, border, spacing, alignment, outline, cursor, position, stacking and pointer behaviour. The [triangle test](../../apps/playground/browser/triangle.spec.ts) checks the keyboard order and focus styling on subsequent runs.

## Representative captures

[Primary focus](1280-focus0.png) · [Forced-colours focus](960-focus1.png) · [Phone drop hint](390-drop.png)

Each linked capture is byte-identical to its pre-migration counterpart. No hosted or physical phone comparison was performed.
