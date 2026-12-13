# `int()` rounds down

*Flexi + Geiss - antagonizing beat detection codes* now matches projectM 4.1.3 at all five checkpoints on the Apple M4 Pro. Before, it passed only frame 1. projectM registers the EEL function `int()` as `floor`, but Mleko truncated toward zero, so a negative fraction landed one integer higher. Replaying all 75 renderable originals that call `int()` in their equations gained four checkpoints and lost none. The ledger now records **514 matches, 27 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Source and native controls

projectM-eval’s function table maps `int` to `prjm_eval_func_floor`, in the pinned crate’s `vendor/projectm-eval/projectm-eval/TreeFunctions.c`. The [fixture](../../fixtures/int-floor.milk) places four shapes at `x = 0.5 + 0.1*int(…)`. Floor and truncation disagree for the two negative fractions and agree for the two controls.

| Shape | Argument | Floor | Truncation | projectM x | Mleko before | Mleko after |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Red | −1.5 | −2 | −1 | 0.2984 | 0.3984 | 0.2984 |
| Green | −0.25 | −1 | 0 | 0.3984 | 0.4984 | 0.3984 |
| Blue | 2.7 | 2 | 2 | 0.6984 | 0.6984 | 0.6984 |
| White | −3 | −3 | −3 | 0.1984 | 0.1984 | 0.1984 |

Each position is the shape’s horizontal centroid as a fraction of the 640-pixel frame. Without the correction, the fixture fails at every checkpoint with precision and recall of 0.5. With it, all five checkpoints match projectM in every RGB byte. [Fixture measurements](fixture-metrics.json)

## Production change

The equation evaluator now computes `int()` with `Math.floor`. A unit test covers both negative fractions, a positive fraction and a negative integer. Mesh equations use the same evaluator, so per-pixel code changes with it. [Equation evaluator](../../../packages/mleko/src/eel.ts)

## Full corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. We selected every original whose equations call `int()`: 69 matches, 6 divergences and 2 import failures. Fresh projectM references were captured for the 75 renderable originals, and each was replayed at frames 1, 30, 60, 90 and 120. Two originals changed, and the other 73 kept identical measurements. [Replayed originals](affected.json)

| Original | Frame | Mean RGB error before → after | Outliers before → after |
| --- | ---: | ---: | ---: |
| antagonizing beat detection codes | 30 | 2.6873 → 0.0184 | 5.8867% → 0% |
| | 90 | 12.5574 → 0.0180 | 17.2812% → 0% |
| | 120 | 11.6037 → 0.0238 | 15.7391% → 0% |
| shifter - robotopia | 120 | 0.1681 → 0.1630 | 0.0027% → 0.0027% |

In *antagonizing beat detection codes*, the per-pixel equations compute rotation and zoom from `int(1+ry*2.864)` and `int(1+rx*2.654)`. Those arguments are negative across part of the mesh. *robotopia* matched before and still matches.

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison int-floor'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/int-floor.milk
```

To replay the originals, pass each name in [affected.json](affected.json) to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/astral-remainder/corpus.json --select '^Milkdrop-Original/shifter - robotopia\.milk$'
python3 verification/native/closeout.py verification/classic/astral-remainder/corpus.json "$BATCH"
```
