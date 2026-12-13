# Integer remainder in *astral projection*

*Flexi + Martin - astral projection* and *Flexi - braggadocio* now match projectM 4.1.3 at all five checkpoints on the Apple M4 Pro. Both failed at frame 1. Mleko’s remainder operator kept the exact value of an out-of-range dividend, whereas projectM converts each operand to a 32-bit integer. Replaying the 270 renderable originals that use the operator gained four checkpoints and lost none. The ledger now records **513 matches, 28 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frames diverged

At frame 1 Mleko drew 933 pixels that projectM left black or dimmer, scattered across the whole frame in 2 × 2 blocks. Custom wave 0 draws 512 thick additive dots. Each dot’s position starts from a pseudo-random remainder.

```
xx = ((sample*0983624912364)%10000000+100)/10000000;
yy = ((xx*1896575575)%10000000+100)/10000000;
zz = ((yy*58652340875)%10000000+100)/10000000;
```

projectM-eval computes `%` as `(int)a % (int)b` in C. On arm64 that cast truncates toward zero, clamps to the signed 32-bit range and converts NaN to zero. Every sample above about 0.0022 makes a dividend beyond 2³¹ − 1, so nearly all 512 dots share one remainder and one position. Mleko truncated without clamping, so each dot kept a distinct remainder and its own position. The cast is in `prjm_eval_func_mod` in the pinned crate’s `vendor/projectm-eval/projectm-eval/TreeFunctions.c`.

## Native controls

The [fixture](../../fixtures/remainder-clamp.milk) places four shapes by one remainder each. Clamping and plain truncation place each shape differently, so projectM’s own frames decide between them.

| Shape | Remainder | projectM x | Mleko before | Mleko after |
| --- | --- | ---: | ---: | ---: |
| Red | `3000000000 % 10000000` | 0.4727 | 0.0984 | 0.4727 |
| Green | `(0-3000000000) % 10000000` | 0.5242 | 0.8984 | 0.5242 |
| Blue | `2500000000 % 3000000000` | 0.2984 | 0.6984 | 0.2984 |
| White | `asin(2) % 7` | 0.7984 | 0.1984 | 0.7984 |

Each position is the shape’s horizontal centroid as a fraction of the 640-pixel frame. The clamped model predicts 0.474, 0.526, 0.300 and 0.800 before pixel-centre placement. With the correction, all five checkpoints match projectM in every RGB byte. Without it, the comparison fails at every checkpoint. [Fixture measurements](fixture-metrics.json)

## Production change

The remainder in the equation evaluator converts both operands as the arm64 cast does. It still reads the dividend first, because a native trace of `rand(100)%rand(20)` fixes the order of random draws. A zero divisor still yields zero, and the result is never negative zero. A unit test covers large positive and negative dividends, a large divisor, NaN, and negative operands. [Equation evaluator](../../../packages/mleko/src/eel.ts)

## Full corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. We selected every original whose equations use `%` or the single `&` that projectM reads as remainder: 249 matches, 21 divergences and 10 import failures. Fresh projectM references were captured for the 270 renderable originals, and each was replayed at frames 1, 30, 60, 90 and 120. Two originals changed. The other 268 kept identical measurements. [Replayed originals](affected.json)

| Original | Frame | Mean RGB error before → after | Outliers before → after | Precision before → after |
| --- | ---: | ---: | ---: | ---: |
| astral projection | 1 | 0.0201 → 0.0018 | 0.0875% → 0.0055% | 0 → none active |
| | 120 | 1.0789 → 0.0204 | 3.6148% → 0.0520% | 0.887 → 1.000 |
| braggadocio | 1 | 0.4276 → 0.0005 | 0.5820% → 0% | 0.888 → 1 |
| | 90 | 1.0399 → 0.0000 | 1.6828% → 0% | 0.634 → 1 |

Twelve other originals use the same dot formula, but all twelve disable that wave. The remaining operands, such as `frame%6`, stay within the 32-bit range.

## Next difference

At frame 1 of *astral projection*, 329 pixels still differ by one level. All lie in x 274–333 and y 199–371, where the three central custom waves draw.

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison remainder-clamp'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints. The capture prints a manifest whose reference directory holds the five PNG frames.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/remainder-clamp.milk
```

To replay the originals, pass each name in [affected.json](affected.json) to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/fractopia-frame4/corpus.json --select '^Milkdrop-Original/Flexi \+ Martin - astral projection\.milk$'
python3 verification/native/closeout.py verification/classic/fractopia-frame4/corpus.json "$BATCH"
```
