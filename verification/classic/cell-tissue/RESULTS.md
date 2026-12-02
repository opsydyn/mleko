# Flexi – cell tissue

On 2 December 2026, the original preset passed all 120 frames in standalone Widmo against native projectM 4.1.3. Both engines ran on an Apple M4 Pro, at 640 × 400 and 60 logical frames per second, with the same 48 kHz synthetic stereo input. The browser was Chrome 158.0.8127.107 with hardware WebGPU. The standalone checkout used for the change was based on `6821b7c`. [Per-frame measurements](metrics.json) · [Widmo frame 120](widmo-120.png) · [Native frame 120](native-120.png)

| Across 120 frames | Measured | Existing limit |
| --- | ---: | ---: |
| Largest mean absolute RGB error, channel levels out of 255 | 1.0403 | ≤3 |
| Largest fraction of pixels with any channel differing by more than 16 | 0.511% | ≤3% |
| Lowest foreground precision and recall | 100% each | ≥90% each |
| Smallest reference foreground, 16-pixel interior margin | 223,741 pixels | Report empty masks |

The screenshot shows the original file dropped onto the localhost playground, advanced to frame 60. The player uses the synthetic stereo source. These measurements establish fixed-step audio-reactive rendering. Measuring live MP3 speaker-to-display latency requires a separate timing experiment.

[![Standalone Widmo rendering Flexi at frame 60](playground.png)](playground.png)

## Inputs and controls

- Preset SHA-256 `bc78f735a8eed4d7ac9ffc340a008018df9fc38d2df41c893cbc70051cc54b16`. [Original preset at the measured revision](https://github.com/projectM-visualizer/presets-milkdrop-original/blob/e03b83e3338d8f1ed6cbcf908c719f249ef24288/Milkdrop-Original/Flexi%20-%20cell%20tissue.milk)
- Texture SHA-256 `73c63dafb7f61ea742ba0612cd9b070a62d66e5e4c28abfac738acfa9aaeeaf8`. The browser served the same 53,403-byte JPEG given to native projectM. This third-party image comes from the upstream MilkDrop texture collection. [Pinned upstream asset](https://github.com/projectM-visualizer/presets-milkdrop-texture-pack/blob/6368812f27bc747b517218fbf89d21d59afce4d9/textures/cells.jpg)
- Repeating the native capture with the bundled texture produced identical PPM bytes at frames 1, 30, 60, 90 and 120. With an empty texture directory the largest channel value at each checkpoint was 1. At frame 120, removing the texture changed the mean channel value by 108.68 levels in absolute terms.
- Before correcting the audio precision, the translated shader rendered but its frame-120 mean RGB error reached 5.094. The preset accumulates weak-band energy into its warp. Matching projectM’s sample damping, spectrum rounding and envelope precision brought frame 120 to 0.9914. The image gates were held fixed.
- The hardware lifecycle test exercises a 404, successful retry, texel sampling, resize, preset replacement and session closure. It checks the served digest, reads the expected pixel from the decoded source and accounts for every GPU texture at close.

## Collection and regression results

The same 552 hashed originals yielded 150 imports, 78 five-checkpoint matches, 72 visual differences and 402 import errors. Of 750 measured checkpoints, 531 passed. Of the 59 earlier shader-body diagnostics, 42 still stop there, 16 now report a later unsupported construct, and Flexi passed. [Per-preset results and the next diagnostic for each advanced file](corpus.json)

Two earlier visual outcomes also changed. *shifter - tumbling cubes* now passes. *Bmelgren - Pentultimate Nerual Slipstream (Tweak 2)* now fails foreground precision at frame 90. Three foreground pixels agree. At (343, 190) Widmo’s green channel is 49 and projectM’s is 47, crossing the threshold of 48. This gives 75% precision, 100% recall and mean RGB error 0.00188. The earlier code passed that checkpoint in the same browser. This is a recorded regression. The corpus comparison exits nonzero.

All eight full-sequence cases passed in the delivered production build, 960 comparisons in total. They include afterglow, club, evolving, 003, Airhandler, Swirlie 4, A Million Miles from Earth and Flexi. The separate First Light PCM and recorded-signal checks also passed all 120 frames in the integration worktree.

The freshly executed Moon gate completed all 13 tasks in the delivered checkout, including 253 unit tests and 14 hardware-browser tests. Type checking, Oxlint, Oxfmt, dead-code detection, the showcase build and the effect-knobs installation check passed. Advisory mutation testing in the integration worktree caught 72 of 76 audio mutations, 45 of 130 visual mutations and 4 of 32 WebGPU mutations. Of the latter, 26 had no unit coverage and two were unviable. The browser tests exercise resource disposal on a real device.

## Reproduce

Use the macOS toolchain in the [collection instructions](../RESULTS.md). Run from the repository root with Chrome installed. The native executable prints its path at the end of the build. The native capture and the browser must both request all frames.

```sh
work=$(mktemp -d)
git clone https://github.com/projectM-visualizer/presets-milkdrop-original.git "$work/presets"
git -C "$work/presets" checkout --detach e03b83e3338d8f1ed6cbcf908c719f249ef24288
preset="$work/presets/Milkdrop-Original/Flexi - cell tissue.milk"
shasum -a 256 "$preset" packages/widmo/assets/cells.jpg
bash verification/native/build.sh "$work/first-light" > "$work/build.log"
native=$(sed -n 's/^Reference executable: //p' "$work/build.log")
WIDMO_ALL_FRAMES=1 WIDMO_CAPTURE_ONLY=1 WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" \
  bun verification/native/corpus.ts "$native" "$preset" > "$work/capture.log"
manifest=$(sed -n 's/^Native comparison manifest //p' "$work/capture.log")
bun run build
WIDMO_ALL_FRAMES=1 WIDMO_RGB_MASK=1 WIDMO_MILK_CORPUS="$manifest" \
  bunx playwright test -c apps/playground/playwright.config.ts -g 'native comparison Flexi' \
  --output="$work/browser"
```
