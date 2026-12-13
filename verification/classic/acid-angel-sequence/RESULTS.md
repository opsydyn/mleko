# Acid Angel crosses the main-texture tolerance in the frame-9 warp

Frames 4–8 pass the established image thresholds at all three stages. On frame 9 the warp is the first stage in this sequence where more than 3% of pixels differ by over 16 RGB levels. The earlier frame-4 failure was in the final composite output, which is a separate measurement.

| Frame / run | Feedback entering warp | Warp output | Post-overlay output |
| --- | ---: | ---: | ---: |
| 8, original | 1.499% | 2.576% | 2.500% |
| 9, original | 2.500% | **3.860%** | 3.855% |
| 9, replay with native feedback | 0.000% | **1.375%** | 1.378% |

The original frame-9 warp's mean absolute RGB error was 1.431 levels. With the native input it fell to 0.524. Foreground precision and recall were 1 for both warp comparisons. The input substitution alone moved both warp and overlay inside tolerance. A measurable same-input warp difference remains. These measurements locate a threshold crossing and demonstrate feedback accumulation; they do not identify its initial source or apportion error linearly between stages.

[Native warp](native-9-warp.png) · [Mleko warp](mleko-9-warp.png) · [Mleko warp with native feedback](mleko-replay-9-warp.png)

## Evidence

The native reference and hardware Chrome each rendered the original preset on Apple M4 Pro with the standard 640 × 400 fixed clock and audio fixture. The SHA-256 of the original was `81654bb9a443cdb571201a87ebe1c2970bf49591a54593757cd4fb3eed871255`. All 81 stage comparisons were recorded. Frames 4 and 30 reproduced every metric in the preceding trace. In each engine, the incoming feedback RGB image exactly equalled its own preceding post-overlay RGB image on all 26 transitions from frame 4 through frame 30. [Sequence measurements](sequence.json)

In a fresh run, Mleko advanced from reset through frame 8 normally. Immediately before frame 9's warp draw, a GPU buffer-to-texture copy overwrote the previous history texture with the captured native RGBA8 bytes. An independent readback of that input had zero RGB error. The authored warp, geometry and audio state continued normally. [Replay measurements](replay.json)

## Reproduction

Use the [previous stage-capture instructions](../acid-angel-stages/RESULTS.md#reproduce). In the native probe change its gate from `(frame != 4 && frame != 30)` to `(frame < 4 || frame > 30)` before compiling. Run the native process once. Apply the previous browser probe followed by [sequence.patch](sequence.patch), rebuild the playground, and run the same Playwright probe. For measurement, run a copy of the previous measure.ts in the same directory with its outer loop changed to `for (let frame = 4; frame <= 30; frame++)`.

For the counterfactual replay, apply [replay.patch](replay.patch) on top of the sequence probe, rebuild, and set `MLEKO_NATIVE_INPUT` to the absolute path of `9-feedback.rgba` from the native run. Use a fresh Playwright output directory and measure only frame 9. The probes and the input override are verification-only.

The [frame-9 UV comparison](../acid-angel-uv/RESULTS.md) measures the sample locations used by both warp draws.
