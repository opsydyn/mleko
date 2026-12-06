# Per-pixel radius and angle

Per-pixel equations now receive projectM 4.1.3’s float32 mesh radius and angle on the Apple M4 Pro. projectM rounds each vertex’s aspect-scaled coordinates to float32, takes `hypotf` and `atan2f` of them and widens the results to double. Widmo computed both values from the exact products in float64. Controls that read the last bits of `rad` or `ang` therefore differed from projectM at nearly every pixel. Four of the five controls now match exactly. The fifth reads the last bit of every angle. It still differs around the 52 of 825 vertices where macOS `atan2f` does not return the nearest float32. Replaying the 214 importable originals whose per-pixel equations name `rad` or `ang` gained 3 checkpoints and lost none. *Bmelgren & Krash - Rainbow Orb Peacock (Lonely Signal Gone Mad Mix)* now matches projectM at all five, with at most 18 pixels per checkpoint differing by no more than 2 levels. *martin - unholy amulet* now matches byte for byte at all five, and byte-identical checkpoints rose from 440 to 451. The ledger records **518 matches, 23 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the values differed

After the [warp-mesh correction](../ouboros-warp-mesh/RESULTS.md), a control whose per-pixel equation sets `zoom=1.01+0.02*ang` still differed from projectM at 243 to 606 pixels per checkpoint. Five controls added per-pixel equations to the [warp-mesh fixture](../../fixtures/warp-mesh-precision.milk), which writes the low bits of the warp coordinate:

| Per-pixel equations | Differing pixels per checkpoint, before | After |
| --- | ---: | ---: |
| `dy` from the fraction of `rad` × 2²⁰ | 254,565–254,627 | 0 |
| `dx` from the fraction of the magnitude of `ang` × 2²², where that magnitude exceeds 2 | 113,983–113,985 | 0 |
| Both of the above | 255,242–255,292 | 0 |
| `zoom=1.01+0.02*ang` | 243–606 | 0 |
| `dx` from the fraction of `ang` × 2²⁰ | 255,947–255,958 | 42,712–42,713 |

[Controls](trace.json)

## projectM’s rule

`PerPixelMesh.cpp` computes `hypotf(x * aspectX, y * aspectY)` and `atan2f(y * aspectY, x * aspectX)` in float32 when the viewport changes. It sets the centre vertex’s angle to zero. The per-pixel context receives both values converted to double. At each of 13 viewport sizes, Widmo’s float64 angle differed from macOS `atan2f` at 808 of 825 vertices: every vertex whose angle is not zero. The float32 rounding of V8’s `Math.hypot` of the rounded products equals macOS `hypotf` at all 10,725 vertices of those sizes.

## The remaining angle difference

macOS `atan2f` is not correctly rounded. Over the 10,712 vertices of those sizes other than the centres, it returned the neighbour of the nearest float32 at 720: 484 below it and 236 above. At 640 × 400 that happens at 52 of 825 vertices. Sixteen of them lie on the negative x axis. There `atan2f(+0, −1)` returns `0x1.921fb4p+1`, the float32 just below `0x1.921fb6p+1`, which is the one nearest π. It also differed at 115,240 of 2,000,000 random inputs. Neither `atan` nor `atanf` of the float32 quotient reproduces it.

Widmo supplies the nearest float32. At every vertex of those sizes whose angle a float32 cannot represent exactly, V8’s double `atan2` lies at least 247,944 double ulps from a float32 rounding midpoint. Rounding it therefore picks the nearest float32.

In the last-bit control, 42,713 pixels still differ at frame 1. Each lies in a mesh cell with one of the 52 vertices at a corner, and each of the 52 has differing pixels beside it. With rows counted from the bottom instead, 19,627 differing pixels fall outside those cells, so the match does not follow from the cell size alone. Widmo does not reproduce one platform’s maths library, so this control keeps its residual on the macOS reference.

![Last-bit angle control at frame 30 after the change, with the 52 vertices marked](angle-residual.png)

*Frame 30 of the last-bit angle control after the change. Orange marks a pixel whose RGB bytes differ from projectM’s. White squares mark the 52 vertices where macOS `atan2f` does not return the nearest float32, including the row along the negative x axis.*

## Production change

The vertex loop rounds the aspect-scaled coordinates to float32 once. It sets `rad` to the float32 rounding of their `Math.hypot` and `ang` to the float32 rounding of their `Math.atan2`. The same radius still feeds the warp vertex shader, so the loop computes one radius per vertex instead of two. At the centre, `atan2` of two positive zeros is zero, as projectM’s explicit rule requires. Frame timing was not measured for this change. [Mesh values](../../../packages/widmo/src/legacy.ts)

## Regression fixture

The [fixture](../../fixtures/per-pixel-polar-precision.milk) combines three controls: the radius fraction, the angle fraction where the magnitude of `ang` exceeds 2, and `zoom=1.01+0.02*ang`. Every float32 between 2 and 4 is a multiple of 2⁻²², so the angle fraction is zero for any float32 angle and does not depend on the last bit of `atan2f`. A float64 angle usually leaves a fraction. The zoom term checks the angle’s value.

Before the change, between 255,244 and 255,286 pixels differed from projectM at frames 1, 30, 60, 90 and 120, with a mean RGB error near 53.5. With it, all five checkpoints match byte for byte, and the comparison requires every RGB byte to equal projectM’s. Reverting only the radius left 254,602 to 254,663 pixels differing per checkpoint. Reverting only the angle left 113,984 to 114,142. [Fixture measurements](fixture-metrics.json)

A unit test compares `rad` and `ang` with literal macOS `hypotf` and `atan2f` results at four vertices and the centre at 640 × 400. Before the change it failed at the first vertex, where the radius differed by 2.4 × 10⁻⁸ and the angle by 6.9 × 10⁻⁸. Both aspects are exact float32 values at 640 × 400, so the test also checks one vertex each at 401 × 641 and 640 × 401, where the shorter side’s aspect is not. A float64 aspect on either axis, or an unrounded product on either axis, fails at least one of the three viewports.

![Fixture pixels differing from projectM at frame 30: before and after the change](fixture-differences.png)

*Frame 30 of the fixture. Orange marks a pixel whose RGB bytes differ from projectM’s. Left: before the change. Right: after it.*

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The per-pixel equations of 216 originals name `rad` or `ang`, ignoring `//` comments. The 214 that import were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. The other two still fail to import. Measurements changed for 170 originals. No checkpoint changed from passing to failing. *Rainbow Orb Peacock (Lonely Signal Gone Mad Mix)* gained frames 30, 60 and 120. Its mean RGB error at frame 120 fell from 21.88 to 0.000005, where four pixels still differ by one level. *martin - unholy amulet* became byte-identical at frames 90 and 120 and now matches byte for byte at all five. [Replayed originals](affected.json)

| Measure | Before | After |
| --- | ---: | ---: |
| Byte-identical checkpoints of the 214 replayed originals | 105 | 116 |
| Byte-identical checkpoints of all 541 importable originals | 440 | 451 |
| Mean RGB error over all 2,705 checkpoints | 0.2968 | 0.2863 |

Of the 1,070 replayed checkpoints, mean RGB error fell at 486 and was unchanged at 516. It rose at 68. Sixty-five of those rises are in 42 originals that still match at all five checkpoints, none by more than 0.0091. The other three are at frames 60, 90 and 120 of *martin - volcano*, which still diverges from frame 30. The largest is 0.017 at frame 60, where the error was already 8.03. *yin - 300 - Daydreamer* and *Unchained - Free to Feel (Valium Remix)* still diverge without a change in outcome.

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison per-pixel-polar-precision'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
WIDMO_CAPTURE_ONLY=1 WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/per-pixel-polar-precision.milk
```

To replay the originals, pass each name in [affected.json](affected.json) to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 -c 'import json, re, sys; sys.stdout.write("".join("--select\0^" + re.escape(r["name"]) + "$\0" for r in json.load(open(sys.argv[1]))))' \
  verification/classic/per-pixel-polar/affected.json |
  xargs -0 python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/ouboros-warp-mesh/corpus.json
python3 verification/native/closeout.py verification/classic/ouboros-warp-mesh/corpus.json "$BATCH"
```
