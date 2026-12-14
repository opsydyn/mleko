# @mleko/playground

Mleko’s browser app combines the Player, two-deck DJ desk and visual Rack.

## Tutorial

Follow the [workspace setup](../../README.md#tutorial) and wait for **Ready**. Select **Demo** to hear the decks mix. Switch to **Player** and press **Pause** to stop both decks. Open `/?scene=triangle` and press Tab. A white ring should surround **Toggle mesh**. Press Enter to hide the triangle and again to bring it back.

## How-to guides

- [Check link previews and refresh social artwork](../../docs/social-sharing.md).
- **Share a view.** Select DJ, Rack or Player and copy the URL. Opening the link selects that view without loading your files or starting Demo. Back and Forward switch views within the current session. Reloading restores only the view.
- **Change the controls.** Use `Style.make` from `@pleat/core` and pipe a builder through `css` from `@pleat/ui`. Follow the [triangle buttons](src/controls.ts) for a shared style, a primary variant and keyboard focus. Keep the [drop hint](src/shell.ts) transparent to pointer events. See the [visual comparison](../../verification/pleat/RESULTS.md) for the expected appearance.
- **Check a change.** Run `bun moon run playground:test` and `bun moon run playground:gpu` at the workspace root. The [triangle tests](browser/triangle.spec.ts) cover keyboard focus and GPU lifetime. The [file tests](browser/files.spec.ts) exercise drag and drop.
- **Recover from a rejected preset.** Read the status line, leave the current picture running and select another file. Try **Example .milk** to isolate a file-specific failure.

## Reference

| Query                  | What opens                    |
| ---------------------- | ----------------------------- |
| `/?mode=dj`            | Two-deck DJ desk              |
| `/?mode=rack`          | Visual Rack                   |
| `/?mode=player`        | Player (also `/?mode=video`)  |
| `/?clock=manual`       | Player with manual stepping   |
| `/?probe&clock=manual` | First Light reference scene   |
| `/?scene=triangle`     | Mesh controls and GPU session |
| `/?scene=rack-view`    | Rack view test scene          |

Missing or unknown modes open Player. The [entry point](src/main.ts) selects the scene. [Pleat aliases](pleat.ts) resolve the vendored sources for Vite and Vitest. The [root guide](../../README.md#player-rendering-options) lists the rendering profiles.

## Explanation

The HTML shell owns interaction and status. A separate GPU host presents the picture. Both use Effect UI, so a control can send a scene update without replacing the canvas. Pleat supplies both component styles and [page rules](src/styles/index.ts). The import order matters when the desk and Player share selectors.

The [Vite plugin](vite.config.ts) loads the rules in an isolated Pleat registry with `runnerImport` and watches their dependencies. It serves `virtual:mleko.css` in development and emits a stylesheet in production. The `mleko` cascade layer follows `pleat` so page layouts can override component atoms. After changing either layer, [compare both builds](../../verification/pleat/LAYOUTS.md).
