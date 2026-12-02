# Why Acid Angel's first border misses projectM feedback

With the original preset, both engines evaluated the same outer-border color on frame 1 to within 0.000001 per channel. projectM had the history framebuffer bound immediately before updating its blur textures. By the time it drew the border, the default framebuffer was bound. Widmo drew the border into history. Forcing a constant color reproduced the difference. Removing just the four composite blur lookups restored the native history binding and the first border.

| Frame-1 condition | Native draw binding before blur → at border | Native history corner after border | Widmo history corner after border | History pixels changed by border, native / Widmo |
| --- | --- | --- | --- | ---: |
| Original | 6 → 0 | (0, 0, 0) | (16, 16, 0) | 0 / 24,960 |
| Constant RGB with blur | 6 → 0 | (0, 0, 0) | (26, 13, 6) | 0 / 24,960 |
| Same RGB without blur | 6 → 6 | (26, 13, 6) | (26, 13, 6) | 24,960 / 24,960 |

Each history corner started black on frame 1. The constant control set outer RGB to (1, 0.5, 0.25) and retained the original 0.1 alpha. In all three controls on frame 2, projectM retained history binding 7 and both engines changed 24,960 history pixels. With blur, their starting histories already differed. Without blur, both corners moved from (26, 13, 6) to (49, 24, 12). Binding numbers are local to the native process. Zero identifies the default framebuffer.

In the pinned projectM source, MilkdropPreset/BlurTexture.cpp calls AllocateTextures before querying the framebuffer to restore. On the first allocation, Renderer/Framebuffer.cpp's SetSize finishes by binding framebuffer zero. With unchanged dimensions, AllocateTextures returns early on later frames. This accounts for the observed binding sequence and explains why changing the border equations would miss the cause.

The next implementation should apply Widmo's existing blur-allocation visibility flag to the legacy border draw, with regression coverage for both blur and no-blur presets. Test a resize separately and replay Acid Angel's original 120 frames before generalizing the behavior. The [single-frame substitution experiment](../acid-angel-startup/RESULTS.md) quantifies the expected downstream impact.

## Reproduction

- Use Widmo revision `75b20ef` and the original Acid Angel file identified by SHA-256 in [controls.py](controls.py). Run `python3 controls.py "$original" "$work/controls"` from this directory. The generated controls retain the waveform and render graph inputs apart from the specified equation and texture-lookup changes.
- Follow the [native reference procedure](../acid-angel-early/RESULTS.md#evidence-and-reproduction). After applying the early-frame native patch, run `python3 native-probe.py "$libprojectm_source"` before building. For each of original, constant and constant-no-blur, run the reference in a separate process with its generated preset. Set WIDMO_STAGES and the positional output directory to the existing directory `$work/$name`, WIDMO_TRACE to a signals file within it, and WIDMO_TEXTURE_DIR to Widmo's assets. Redirect stdout and stderr to `$work/$name/log`.
- Apply the early-frame browser patch to a clean Widmo checkout. From that checkout run this directory's [browser-probe.py](browser-probe.py), copy [border.spec.ts](border.spec.ts) into apps/playground/browser, and run `bun run build`. With WIDMO_BORDER_DIR set to the absolute work directory, run `bunx playwright test -c apps/playground/playwright.config.ts border.spec --repeat-each=2`. Each case records both sets of channel values, pre/post corner RGB and changed-pixel counts. Native post-border bytes must match its pre-composite readback.
- Twelve hardware Chrome cases passed on Apple M4 Pro at 640 × 400. Each repeat produced identical records. Each native process completed 120 frames and emitted GL 0x500 at initialization and before its first default-framebuffer readback, as in the earlier investigation. These measurements cover startup at a fixed resolution. [All six paired records](metrics.json)

The [production fix and consecutive-frame measurements](../acid-angel-border-fix/RESULTS.md) include both resize cases and the no-blur control.
