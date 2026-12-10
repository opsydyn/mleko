# Moebius beasts: the last bit of macOS libm

_stahlregen + flexi - what's on a moebius beasts mind_ matches projectM 4.1.3 at all five checkpoints. Apart from _Goody - Vertigo_, it carried the most remaining error of any passing original: 0.283 at frame 120, and 2.392 at frame 96 between checkpoints. This round traced that error to the four bouncing balls its frame equations move. projectM's evaluator calls macOS libm, which misses the correctly rounded `cos`, `atan2` and `sin` by one unit in the last place at a few arguments. Widmo's evaluator runs in Chrome, whose results at those arguments are correctly rounded. The balls start at one point, so their collisions amplify that last bit until they part at frame 42 in different directions. No production code changes, and the ledger is unchanged. [Measurements](measurements.json)

![Frames 41, 42, 50 and 96 of moebius beasts mind: projectM, Widmo and the pixels that differ](divergence.png)

_Frames 41, 42, 50 and 96 of stahlregen + flexi - what's on a moebius beasts mind, top to bottom. Left: projectM. Middle: Widmo. Right: pixels that differ, red where Widmo is brighter and blue where it is darker, at full colour from eight levels. Frame 41 differs at 1,708 pixels and frame 96 at 164,439._

## The ball positions

The composite maps the image through a product of four complex factors, one for each ball, `8*(uv + float2(q1,q2))` to `8*(uv + float2(q7,q8))`, and inverts it. Near its poles a small change in a ball's position moves whole regions of the image. The stored image never differs by more than one level, except at one pixel in 120 frames, so the composite's large differences come from its inputs.

A copy of the preset wrote `q1` to `q8` bit-exactly through its composite at every frame. All eight were identical in both renderers through frame 41, and the four balls shared one position. At frame 42 the balls parted, and every value differed, `q1` by 1.5 × 10⁻⁵. The composite's error grows from that frame.

## Replaying the frame equations

[replay.ts](replay.ts) runs the preset's init and frame equations through Widmo's own evaluator, with the reference harness's clock and audio, and prints `q1` to `q8` as the shaders receive them:

| Replay                                               | Matches                                      |
| ---------------------------------------------------- | -------------------------------------------- |
| With macOS libm's `sin`, `cos`, `atan2` and the rest | projectM's readout at all 960 values         |
| In Chrome, as Widmo runs                             | Widmo's readout at all 960 values            |
| The two replays against each other                   | 328 of 960, differing at every value from 42 |

So the whole difference in the balls comes from the maths library, and none from the evaluator itself.

## The library's rounding

Through frame 42 the equations make 1,464 distinct calls to `cos`, `atan2`, `sin` and `asin`. Each result was compared with the correctly rounded value, from an 80-digit evaluation:

| Function | Distinct calls | macOS libm not correctly rounded | Chrome not correctly rounded |
| -------- | -------------: | -------------------------------: | ---------------------------: |
| `cos`    |            802 |                               41 |                            0 |
| `atan2`  |            459 |                               46 |                            0 |
| `sin`    |            202 |                                2 |                            0 |
| `asin`   |              1 |                                0 |                            0 |

The two libraries disagree at exactly the 89 calls where macOS libm is one unit in the last place off. The balls' collisions read `atan2` of their separations and the `cos` of angle differences, so each such call nudges their velocities.

## Across the corpus

The init and frame equations of all 552 originals were replayed for 120 frames both ways, comparing every register at float32 precision after each frame. Ten did not parse. Only three differ: _moebius beasts mind_ from frame 8, and _flexi - bouncing icecubes [good morning edit]_ and _flexi - smouldering_ from frame 88. All three bounce balls in the same way. Wave, shape and per-pixel equations were not replayed.

## What remains

Matching projectM here needs macOS libm's double-precision `sin`, `cos`, `atan2`, `asin` and `exp`, reproduced bit for bit in the evaluator, as Widmo already does for its float32 `atan2f`. Their disassembly runs to 82, 92, 189 and 76 instructions, with table-driven argument reduction for large arguments. This round did not port them. Separately, the stored image first differs at frame 2, at most at 526 pixels, by one level. That difference was not traced.

## Next difference

_Stahlregen & Boz + Eo.S + Geiss + Phat + Rovastar + Zylot - Machine Code (Relief Block Mix)_, the passing original with the next most remaining error, was traced next. Its thick derivative waveform line lit one pixel at frame 1 that projectM left dark. Widmo now draws that line in projectM's flipped frame and computes its vertices in float32, and the original's stored image matches projectM at all 120 frames. [The derivative line on projectM's rows](../derivative-line-rows/RESULTS.md)

## Reproduce the measurements

```sh
bun verification/classic/moebius-libm/replay.ts "$PRESET" > libm.txt
bun verification/classic/moebius-libm/replay.ts "$PRESET" --chrome > chrome.txt
WIDMO_TEXTURE_DIR=packages/widmo/assets bun verification/native/corpus.ts "$REFERENCE" "$READOUT_COPY"
```

The readout copy replaces the composite with `float k = floor(uv.x*8); float v = q1*(k==0) + … + q8*(k==7); v = v*lerp(1, q22, step(0.5, uv.y)); ret = floor(frac((v)*float3(q21,q22,q23))*256)/255;` and adds `q21=1; q22=256; q23=65536;` to the frame equations.
