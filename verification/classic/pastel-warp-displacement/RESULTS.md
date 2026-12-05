# Pastel Primer warp displacement at frame 6

All four frame-6 warp pixels now match projectM. In ordinary synthetic playback on the Apple M4 Pro at 640 × 400, every byte of the warp matches through frame 9. Reading the retained history after the border draw also gives matching hashes for frames 2–9. [Playback measurements](ordinary-playback.json)

## First differing operation

We copied projectM 4.1.3’s incoming RGBA history (640 × 400) and prior blur texture (160 × 100) into the WebGPU inputs immediately before the sixth warp. The captured inputs also matched WebGPU’s ordinary frame-5 attachments byte for byte. Both fixed-input and ordinary playback reproduced the four original pixels.

Both renderers wrote the sampled value or coordinate to a second floating-point attachment while drawing their ordinary warp color. All ten probes preserved the full ordinary color attachment on their respective renderer. At each of the four pixels the base coordinates, blur coordinates and sampled blur values agreed. The first differing value was the horizontal coordinate used to sample the main texture. WebGPU supplied the next higher float32 value in all four cases. [Coordinates, colors and input hashes](frame-6.json)

For example, at pixel (481, 30) the scaled base X was 0.7288217544555664 and the red blur sample was 0.9583333134651184. Multiplying the blur sample by the float32 scale 0.1, rounding the product, and then adding the base gives projectM’s 0.8246550559997559. A fused multiply-add gives WebGPU’s original 0.8246551156044006. The same arithmetic predicted both results at the other three pixels. Forcing fusion reproduced all four color differences. Rounding the displacement before addition cleared all four with both captured inputs and ordinary feedback.

The translator now rounds both vector products in a sum used as a two-dimensional main texture coordinate. The rule uses the parsed expression and component widths. Comparing generated shader hashes across all 541 renderable originals identified one affected file. [Affected original and SHA-256](affected.json)

## Five-checkpoint replay

| Frame | Pixels outside tolerance before | After | Mean absolute RGB error before → after | Result |
| ---: | ---: | ---: | ---: | --- |
| 1 | 0% | 0% | 0 → 0 | Pass |
| 30 | 18.37% | 0% | 5.825 → 0.005 | Pass |
| 60 | 59.33% | 3.48% | 29.756 → 1.213 | Diverges |
| 90 | 64.54% | 30.79% | 19.923 → 9.890 | Diverges |
| 120 | 41.62% | 31.16% | 12.235 → 9.547 | Diverges |

Frame 30 gained a passing checkpoint. Frame 60 exceeds the 3% limit on pixels outside tolerance. The full corpus has 505 matches, 36 visual divergences and eleven original-byte rejections. [Checkpoint summary](checkpoint-summary.json) · [Corpus ledger](corpus.json)

One pixel in the 160 × 100 blur texture produced during frame 7 differs by one level. The first subsequent warp difference occurs at frame 10, where ten pixels differ by one level. The captures locate both events. Their causal connection remains open. [Ordinary playback evidence](ordinary-playback.json)

## Repeat the regression

Build the playground and start its preview. On the reference hardware, the following command verifies the preset hash, loads the original through the playground and checks the ordinary warp on every frame from 1 through 9. On the previous production build, checking through frame 6 stops at frame 6. [Verifier](../pastel-warp-address/verify.ts)

```sh
bun verification/classic/pastel-warp-address/verify.ts "/path/to/ORB - Pastel Primer.milk" http://127.0.0.1:48995 9
```
