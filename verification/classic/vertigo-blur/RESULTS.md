# Vertigo: one blur texel

_Goody - Vertigo_ matches projectM 4.1.3 at all five checkpoints and is byte-identical at frames 1, 30 and 60. It carried the most remaining error of any passing original, 1.713 at frame 90. This round traced that error to a single texel of the first blur texture, one level apart at frame 70. The preset's warp turns that into a displaced sample at frame 71, and its feedback spreads it over the image within 20 frames. The arithmetic that decides the texel was not found. No production code changes, and the ledger is unchanged. [Measurements](measurements.json)

![Frames 71, 74, 77 and 90 of Vertigo: projectM, Widmo and the pixels that differ](divergence.png)

_Frames 71, 74, 77 and 90 of Goody - Vertigo, top to bottom. Left: projectM. Middle: Widmo. Right: pixels that differ, red where Widmo is brighter and blue where it is darker, at full colour from eight levels. Frame 71 differs at 62 pixels near the bottom edge, and frame 90 at 208,460._

## The first difference

Frames 1 to 70 are identical. Its composite shows the warped image unchanged, so frame 71 is also the first frame whose stored image differs, at 62 pixels in one cluster near the bottom edge, x 254 to 262. Some are already six levels apart.

The warp samples the image at `uv − bl`, with `bl = .034*GetPixel(GetBlur1(uv) + sin(ang*20 + .1*time))`: a pixel looked up at a position taken from the blur's colour. Copies of the preset wrote values from the warp bit-exactly at frame 71 only, leaving frames 1 to 70 untouched. At frame 71:

| Value                          | Pixels differing |
| ------------------------------ | ---------------: |
| `uv.x`, `uv.y`                 |                0 |
| `ang`, `sin(ang*20 + .1*time)` |                0 |
| `GetBlur1(uv).x`               |                0 |
| `GetBlur1(uv).y`               |               75 |
| `bl.x`, `bl.y`                 |           65, 75 |

Every difference in `GetBlur1(uv).y` is a multiple of 1/(255·64): one level in one stored texel, times a bilinear weight.

## The blur texel

A second set of copies shows the first blur texture at the centres of its 160×100 texels through the composite, one channel per copy, at every frame. The composite does not feed back, so the image stays as it was. Of 3,360,000 texel values across frames 1 to 70, one differs: green at frame 70, near the bottom edge around x = 256, which projectM stores as 98 and Widmo as 97. The warp at frame 71 reads the blur computed from frame 70's image, and its readouts show that texel through its samples.

The texel lies in the rows where the vertical blur pass darkens toward the edge. projectM computes that darkening as `(1 − e) + e·clamp(sqrt(t)·5, 0, 1)` from float32 uniforms, and Widmo as `1 − e·(1 − saturate(5·sqrt(t)))`. Writing it projectM's way made _Vertigo_ first differ at frame 6 and raised its error at frame 60 from 0 to 6.327, so Widmo's form is the closer one.

A CPU emulation of both blur passes from projectM's frame-70 image reproduced projectM's blur at only 3,855 of 16,000 texels, so it cannot say which value sits on a rounding tie.

## What remains

Locating the tie needs projectM's intermediate texels from the horizontal pass, or an emulation of both passes that reproduces projectM's blur exactly. The single texel is the whole of _Vertigo_'s remaining difference.

A [later round](../vertigo-blur-quad/RESULTS.md) had projectM write those texels. The horizontal pass was exact. The vertical pass darkens the edges by a coordinate the GPU interpolates across projectM's quad, and Widmo's oversized triangle interpolated a different last bit. Widmo now draws the quad, and _Vertigo_ matches at all 120 frames.

## Next difference

_Flexi - predator-prey-spirals [stahlregens gelatine finish]_, the passing original with the next most remaining error, was traced next. Its warp adds a noise product to its colour, which projectM rounds in red and green and fuses into blue when a later statement reads the colour. Widmo now does the same, and the original's stored image matches projectM at all 120 frames. [The noise product fused into blue](../blue-lane-fusion/RESULTS.md)

## Reproduce the measurements

```sh
WIDMO_TEXTURE_DIR=packages/widmo/assets bun verification/native/corpus.ts "$REFERENCE" "$READOUT_COPY"
```

A warp readout copy adds `q20=above(frame,69.5); q12=1; q13=256; q14=65536;` to the frame equations and ends the warp with `ret = lerp(ret, floor(frac((v)*float3(q12,q13,q14))*256)/255, q20);`. A composite readout copy replaces the composite with `ret = GetBlur1((floor(uv*float2(160,100))+0.5)/float2(160,100)).y;`.
