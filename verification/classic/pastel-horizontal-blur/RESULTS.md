# Pastel Primer horizontal blur

*Pastel Primer* passes frames 1, 30, 60, 90 and 120 on the Apple M4 Pro at 640 × 400. All five images have zero pixels outside the standard RGB tolerance. In ordinary synthetic playback the warp attachment matches projectM 4.1.3 byte for byte on every frame from 1 through 30. The first horizontal and vertical blur attachments also match on every frame captured from 1 through 12. [Warp reference](../pastel-warp-address/warp.json) · [Horizontal reference](horizontal.json) · [Vertical reference](blur1.json)

## Which blur texel reaches frame 10?

The level-one blur at frame 7 differed from projectM in one byte. At storage coordinate (121, 7), projectM wrote red 231 and Mleko wrote 232. We changed just that byte before the next warp and let both renderers continue with their ordinary feedback. Frame 10 still differed at the same ten pixels and had the same whole-image hash. A write of red 0 at the same address changed eleven frame-8 warp pixels, confirming the test writes to a texture the warp actually reads.

Frame 9 also had one differing blur byte. At (7, 75), projectM wrote green 16 and Mleko wrote 17. Substituting the native frame-9 blur before frame 10 cleared all ten differences. In a separate run, fixing just the upstream horizontal texel at (15, 150) before the frame-9 vertical pass produced the same result. Coordinates below use storage rows beginning at zero. [Control runs, pixels and hashes](trace.json)

| Intervention on the previous build | Frame-7 blur errors | Frame-9 blur errors | Frame-10 warp errors |
| --- | ---: | ---: | ---: |
| Ordinary playback | 1 | 1 | 10 |
| Correct the frame-7 horizontal texel | 0 | 1 | 10 |
| Correct the frame-9 horizontal texel | 1 | 0 | 0 |
| Correct both horizontal texels | 0 | 0 | 0 |

## First differing operation

The 640 × 400 warp image entering the blur matched projectM at both frames. The eight horizontal samples in the affected channel, the first three partial sums and the normalization factor also agreed. The completed four-pair sum differed by one float32 step. After normalization the two values fell on opposite sides of an RGBA8 rounding boundary.

| Frame and channel | Horizontal texel | projectM sum | Previous Mleko sum | Horizontal byte, previous → reference |
| --- | --- | ---: | ---: | ---: |
| 7, red | (243, 14) | 33.65764617919922 | 33.657649993896484 | 235 → 234 |
| 9, green | (15, 150) | 2.3682353496551514 | 2.3682355880737305 | 17 → 16 |

The blur shader now accumulates each weighted pair with an explicit WGSL `fma` in source order when sampling the main image. Applying that order to the independently captured samples predicts both native sums. The synthetic regression repeats the 16 × 2 input neighborhood across a frame, so it runs without an original preset pack. At frame 1, the previous renderer differed from projectM at 15,455 pixels out of 256,000. The corrected frame matched every pixel. The test allows mean absolute RGB error up to 0.01. [Striped preset](../../fixtures/horizontal-blur-stripes.milk) · [Native frame](stripes.png)

## Scope of the fix

An initial experiment applied ordered accumulation to every horizontal blur level. In a 189-original replay it gained eight checkpoints and lost one. *Fractopia Kaleidoscope* failed frame 120 with 7.07% of pixels outside tolerance. A fresh native capture reproduced the five cached PNG hashes. Applying the correction only to the horizontal pass over the main image reduced that frame to 0.40% outside tolerance. The 3% checkpoint limit is unchanged. The final renderer retains the existing accumulation for passes that sample a blur texture. [Five-checkpoint controls](scope-controls.json)

## Final replay

A fresh scan verified all 552 original file hashes. Of the 541 renderable originals, 189 emitted different GPU shader code. Chrome replayed those 189 against the hash-identified projectM reference at all five standard checkpoints, for 945 comparisons. In that cohort 165 matched every checkpoint and 24 remained divergent. The remaining 352 renderable originals carry forward their previous measurements. [Affected files](affected.json) · [Checkpoint summary](checkpoint-summary.json)

*molten neon fire spirit* and *Pastel Primer* gained full five-checkpoint matches. The cohort gained six passing checkpoints and lost none. The corpus now records 507 matches, 34 visual divergences and 11 original-byte import failures. [Full ledger](corpus.json)

| Pastel Primer frame | Pixels outside tolerance before | After | Mean absolute RGB error after |
| ---: | ---: | ---: | ---: |
| 1 | 0% | 0% | 0 |
| 30 | 0% | 0% | 0.000060 |
| 60 | 3.48% | 0% | 0.000161 |
| 90 | 30.79% | 0% | 0.000070 |
| 120 | 31.16% | 0% | 0.000016 |

The integrated checkout passed strict type checking, lint, formatting, dead-code checks, the production build, 550 unit tests and 151 browser tests. A concurrent run of the unit suite timed out in DJ demo audio synthesis. The full unit suite passed again with its normal timeout.

## Reproduce

Run the striped fixture against the built playground with the regular browser suite. The test loads the preset through the file input, checks for a hardware adapter and compares the screenshot to the retained native frame.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'accumulates the four horizontal'
```

To check the original, start the playground preview, then supply the original file and the preview URL. The verifier checks the file hash and reads the selected attachment directly. On the previous production build the horizontal, vertical and warp checks first failed on frames 5, 7 and 10 respectively.

```sh
verify=verification/classic/pastel-warp-address/verify.ts
refs=verification/classic/pastel-horizontal-blur
bun "$verify" "$PRESET" "$PREVIEW" 12 "$refs/horizontal.json"
bun "$verify" "$PRESET" "$PREVIEW" 12 "$refs/blur1.json"
bun "$verify" "$PRESET" "$PREVIEW" 30
```
