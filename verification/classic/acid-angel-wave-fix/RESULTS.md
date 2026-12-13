# Acid Angel passes the 120-frame comparison

All 120 consecutive frames of the original Acid Angel preset meet Mleko's existing projectM comparison thresholds, up from [103 frames before the custom-waveform fix](../acid-angel-border-fix/sequence.json). The renderer uses viewport width to place the vertically shifted copies of a thick custom waveform. The basic waveform retains its existing placement. No native inputs were substituted during playback.

| Metric across 120 frames | Worst observed | Acceptance |
| --- | ---: | ---: |
| Mean absolute RGB error (8-bit levels) | 0.4885 at frame 106 | ≤ 3 |
| Pixels with any RGB channel differing by more than 16 | 1.748% at frame 90 | ≤ 3% |
| Foreground precision (where defined) | 0.9921 at frame 11 | ≥ 0.9 |
| Foreground recall (where defined) | 0.9951 at frame 90 | ≥ 0.9 |

Five frames matched all RGB bytes. The comparison qualifies this preset at 640 × 400 with the deterministic stereo fixture and synthetic clock on Apple M4 Pro. [Every frame and source digest](sequence.json) · [Mleko frame 87](mleko-87.png) · [Native frame 87](projectm-87.png)

## Regression control

The [custom-line fixture](../../fixtures/thick-custom-line.milk) draws a horizontal red line at a subpixel position chosen to distinguish the two offsets. At 640 × 400 the first native frame had red intensity 128 on rows 199 and 200 at x = 160, 320 and 480, and zero elsewhere in those columns. Before the fix, the browser displayed an extra row at 201. Both the custom-line and basic double-line controls passed after the change. The [matched-input diagnosis](../acid-angel-wave/RESULTS.md) measures the originating vertex displacement.

## Reproduction

Build the [pinned projectM reference](../../native/build.sh). In the Mleko checkout, set MLEKO_TEXTURE_DIR to the absolute packages/mleko/assets path and run the following with the original preset identified by the digest in sequence.json.

```sh
MLEKO_ALL_FRAMES=1 MLEKO_RGB_MASK=1 bun verification/native/corpus.ts "$native" "$acid_angel"
```

The native reference completed 120 frames and emitted the previously observed GL 0x500 at initialization and before the first default-framebuffer readback. All 29 hardware browser cases passed, including the external comparison. Type checking, linting, formatting, dead-code analysis, the playground build and 287 unit tests passed. The broader original preset collection was outside this run.
