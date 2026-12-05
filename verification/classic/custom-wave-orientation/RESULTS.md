# Thick custom-wave coverage in the native framebuffer orientation

On Apple M4 Pro, drawing the waveform in projectM’s framebuffer orientation reproduced all 6,132 previously captured edge masks for *Pastel Primer*. It also reproduced all 4,088 fresh native masks on frames 7 and 10, copies 1 and 2. The original sweep covered frames 1–3, copies 0 and 3. Each comparison checks the entire pixel count and SHA-256 digest of the ordered cells in a 640 × 400 target.

## First difference

At 41 edges, WebGPU and projectM disagreed about a single endpoint pixel. Seventeen adjacent pairs exchanged ownership of a shared pixel, accounting for 34 of those edges. Seven endpoints had a one-sided discrepancy. The remaining edge, frame 3, copy 3, segment 534, exchanged two cells in the interior of the line. [All 42 differences with coordinates](differences.json)

Both engines received the same source vertices, original draw direction, uniform color and cleared target. The WebGPU control used the production midpoint arithmetic. A downward adjustment at half-pixel diamond boundaries corrected 35 edges and made four exact masks differ. Reversing the raster orientation and row order for readback, with the endpoint adjustment removed, corrected all 42 and preserved all 6,090 previous matches. Independently drawn native strips in the two fresh frames checked the result on all 1,022 segments per copy. [Fresh fixtures](held-out-edges.json.gz) · [Render-graph decision](../../../docs/adr/0009-thick-wave-framebuffer.md)

The colored four-copy draw over black matched every RGB pixel on frames 2–12. On frame 1 the previous draw was exact and the new draw differed at nine pixels, five by more than 16 channel levels. A subsequent [draw-target trace](../pastel-draw-target/RESULTS.md) reproduced those nine pixels exactly on the window backbuffer used by projectM at startup. [Full draw measurements](blended-draws.json)

The upload-path regression also checks adjacent green- and red-wave rows over a colored background using the native first-frame RGB values. It covers retention of the original background and the first wave when the second blends. [Preset fixture](../../fixtures/thick-wave-background.milk)

## Ordinary playback

All 101 renderable originals with enabled thick custom lines were replayed against projectM 4.1.3 at frames 1, 30, 60, 90 and 120 with fixed synthetic stereo audio. Across 505 checkpoints, seven gained a pass and none lost one. The cohort now has 97 full matches and four divergences. The corpus has 505 matching originals, 36 visual divergences and eleven original-byte rejections with verified recovery copies. [Current ledger](corpus.json) · [Checkpoint classification summary](checkpoint-summary.json)

Four originals gained a five-checkpoint match.

- Flexi + Geiss — *pogo-cubes on tokamak matter*
- ORB — *Planetary Alignment Acid Burn*
- Stahlregen & Flexi + Geiss — *Liquidity (Dynamic Swirls)*
- fiShbRaiN — *jade nicotine*

*Pastel Primer* still passes only frame 1. Its ordinary-feedback outlier fraction fell on frames 30 and 60 and rose on frames 90 and 120.

| Frame | Mean RGB error before → after | Pixels over 16 channel levels before → after |
| ---: | ---: | ---: |
| 1 | 0 → 0 | 0% → 0% |
| 30 | 18.64 → 17.43 | 53.66% → 50.14% |
| 60 | 36.36 → 30.92 | 64.01% → 60.01% |
| 90 | 20.63 → 20.69 | 61.80% → 62.06% |
| 120 | 14.02 → 16.41 | 39.12% → 42.31% |

## Reproduce the native-mask audit

Run from the Widmo root on a WebGPU-capable browser. The strict sweep loads the captured raw waveform points and expected cell digests for both sets.

```sh
bun run build
WIDMO_FULL_EDGE_SWEEP=1 bunx playwright test -c apps/playground/playwright.config.ts custom-line.spec.ts
```
