# Fractopia Kaleidoscope frame-4 warp

The 20 frame-4 pixels now match projectM 4.1.3 on the Apple M4 Pro. With projectM’s incoming history and both blur textures fixed, Mleko reproduced every RGBA8 byte of the 640 × 400 warp. Both UV components, both sampled main-texture channels and all 256,000 final blue values matched as float32. The frame-3 verifier still reproduces every retained hash. [Inputs, measurements and hashes](trace.json)

| Display pixels | Channel | projectM byte | Mleko before → after | projectM final blue × 255 |
| --- | --- | ---: | ---: | ---: |
| 20 | Blue | 20–23 | one higher → equal | 20.499999–23.499999 |

## Where the values diverged

Every value before the last blue statement matched at all 256,000 fragments. These were the blue main sample, both blur-3 reads, the green main read at the displaced coordinate, and the results after the `× 0.13` and `× 0.95` steps. Each was observed in a separate native capture.

```hlsl
ret.z *= 0.95;
ret.z += 0.03-GetBlur3(uv-floor(uv)).x - tex2D( sampler_main, my_uv - floor(my_uv)).y*0.05;
```

Mleko evaluated the source order. Metal fused it as `fma(b, 0.95, fma(−m, 0.05, 0.03 − x))`. projectM computed `fma(b, 0.95, 0.03) − fma(m, 0.05, x)`. Here `b` is the blue value before decay, `x` the blur-3 red channel and `m` the main-texture green channel. That model reproduced every native float and byte. The previous order differed in 35,004 final values; 34,692 of them were one to three units in the last place apart. Twenty of those crossed an RGBA8 rounding boundary. [Model scores](trace.json)

Observing intermediate values changes projectM’s fused operations. A capture that recorded the steps changed 34,908 final values, and one that recorded the inputs changed 97. The reference therefore records only the final value, beside the sampled blue that was already observed. Every probe left the RGBA8 warp unchanged.

## Scope

projectM did not regroup every subtraction. In the same shader, `ret.y += 0.006-GetBlur3(uv-floor(uv)).x*5` kept its source grouping at all 256,000 fragments. Two presets with operands from interpolated coordinates produced different groupings, so they do not support a general rule. [Interpolated controls](controls/)

To test sampled operands away from the original statement, we appended four probe-only lines to the original warp body. They left history, blur and the warp output unchanged at frame 4.

| Line | Operands | Float differences before | After |
| --- | --- | ---: | ---: |
| e1 | Sampled accumulator and terms | 54,557 | 946 |
| e2 | Sampled accumulator, interpolated terms | 60,102 | 60,102 (rule not applied) |
| e3 | Interpolated accumulator, sampled terms | 58,250 | 139 |
| e4 | Raw sampled accumulator and terms | 23,923 | 482 |

All 139 residual differences in e3 are in the inner product. The three lines share one `Y × 0.05`, and projectM leaves that shared product unfused. The original statement uses its product once, and projectM fuses it.

## Production change

The importer emits `v = roundedScalar(v + c) - roundedScalar(s + t)` for a scalar `v += c - s - t`. It applies only when `c` is a numeric literal and both `s` and `t` read textures. Both observations are needed because Metal otherwise keeps the source order. One subtraction, interpolated operands, vector destinations and plain assignment keep the source order. A unit test covers each excluded form. Disabling the rule made both that test and the frame-4 verifier fail. [Shader translation](../../../packages/mleko/src/milk-shader.ts)

## Regression fixture

The independent [fixture](../../fixtures/sampled-difference.milk) applies the same statement to a coordinate-gradient history. It amplifies the blue result by 2²² so a one-unit change moves the output byte. projectM printed the literal `4194304.` as `4.1943e+06`, so the fixture multiplies by `524288.` and then by `8.`.

| Frame | Outliers before | After | Mean RGB error before | After |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 0% | 0% | 0 | 0 |
| 30 | 44.01% | 0.0047% | 8.462 | 0.0006 |
| 60 | 43.75% | 0.0031% | 8.390 | 0.0007 |
| 90 | 43.72% | 0.0063% | 8.366 | 0.0009 |
| 120 | 43.94% | 0.0016% | 8.421 | 0.0005 |

[Before and after measurements](fixture-metrics.json)

## Full corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. Twenty-two renderable originals emitted different shader code. We captured fresh projectM references and replayed all 22 at frames 1, 30, 60, 90 and 120. The 110 comparisons gained 0 passing checkpoints and lost 0. Twenty originals produced identical measurements. The ledger still records **511 matches, 30 visual divergences and 11 original-byte import failures**. [Affected originals](affected.json) · [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

| Original | Frame-120 mean RGB error before → after | Frame-120 outliers before → after |
| --- | ---: | ---: |
| Fractopia Kaleidoscope | 0.2890 → 0.0435 | 0% → 0% |
| Flexi - smashing fractals [acid etching mix] | 0.2019 → 0.1635 | 0.1844% → 0.0254% |

## Next difference

With projectM’s history and blur supplied at each frame, the warp matched every RGBA8 byte from frame 1 to frame 12. UVs and main samples matched as float32 through frame 11. At frame 12 one fragment differs in its blue main sample without changing a byte. Ordinary playback still diverges below tolerance from frame 4, as the five passing checkpoints allow. [Held-input sweep](trace.json)

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison sampled-difference'
```

For the held-input comparison, start the playground preview. Supply the original *Fractopia Kaleidoscope* file and the preview URL. The verifier checks the original and three retained textures by SHA-256, evaluates four frames and draws the fourth warp from the native inputs. It compares the RGBA8 output, the UV and main samples, and the final blue value. [Verifier](verify.ts)

```sh
bun run preview --host 127.0.0.1
```

```sh
bun verification/classic/fractopia-frame4/verify.ts "$ORIGINAL" "$PREVIEW"
```

To regenerate the native observations on macOS, build the pinned reference with both probes. Set `REFERENCE` to the executable printed by the build, and `CAPTURE` and `FINAL` to new directories. `MLEKO_FRACTOPIA_FRAME` selects the captured frame and defaults to 3. `MLEKO_PROBE_OUTPUT` replaces the recorded float attachment. [Expression probe](probe.patch) · [Expected hashes](trace.json)

```sh
MLEKO_FRACTOPIA_PROBE=1 MLEKO_EXPRESSION_PROBE=1 bash verification/native/build.sh "$REFERENCE_OUTPUT"
mkdir -p "$CAPTURE" "$FINAL"
MLEKO_FRACTOPIA_FRAME=4 MLEKO_FRACTOPIA_CAPTURE="$CAPTURE" MLEKO_TRACE="$CAPTURE/signals.f32" \
  MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" "$REFERENCE" "$ORIGINAL" "$CAPTURE"
MLEKO_FRACTOPIA_FRAME=4 MLEKO_FRACTOPIA_CAPTURE="$FINAL" MLEKO_TRACE="$FINAL/signals.f32" \
  MLEKO_PROBE_OUTPUT='vec4(ret.z, measuredBlue, 0., 0.)' \
  MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" "$REFERENCE" "$ORIGINAL" "$FINAL"
shasum -a 256 "$CAPTURE"/*.rgba "$CAPTURE/uv-and-samples.f32" "$FINAL/uv-and-samples.f32"
```

To replay the affected originals, pass each name in [affected.json](affected.json) to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/fractopia-warp/corpus.json --select '^Milkdrop-Original/Flexi - cell tissue\.milk$'
python3 verification/native/closeout.py verification/classic/fractopia-warp/corpus.json "$BATCH"
```
