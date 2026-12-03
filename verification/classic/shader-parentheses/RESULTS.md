# Grouped scalars in warp multiplication

All five pinned ORB originals first rejected the warp assignment `uv2 = uv + texsize.zx*(q3,q3)`. projectM 4.1.3 produced the same GLSL for that assignment in each original, multiplying by a vector broadcast of Q3. The source lines and generated GLSL are retained in [checks.json](checks.json).

The repeated Q3 alone cannot distinguish the selected operand. The fixture substitutes unequal red-channel literals and uses the X and Y coordinates as green-channel operands. On Apple M4 Pro at 640 × 400 the grouped shader and literal-first control produced identical RGB bytes for all 256,000 pixels at each of frames 1, 30, 60, 90 and 120. The literal-last control differed at every pixel at every checkpoint. The red channel was 32 with the group and 223 with the last operand. projectM’s HLSL parser comment describes last-operand behavior, but the GLSL generator emits the first operand in this multiplication. Direct declarations have a different lowering path. The [hardware WebGPU fixture](fixture/metrics.json) recorded zero pixels outside tolerance at every checkpoint.

| Original | Five-checkpoint outcome |
| --- | --- |
| ORB - Crysal Storm | Passed all five. Frames 1, 30 and 60 were black in both renders. Frames 90 and 120 had visible output, with 2.020% and 2.379% of pixels outside the channel tolerance. |
| ORB - Inferno, Pastel Primer, Quicksand Lab, Quicksand | All four now stop at `Undeclared texture sampler sampler_noise_mq`. |

The scan verified all 552 source hashes. The generated stage code was identical for every prior graph import (481). The ledger carries their earlier measurements forward. Five passing checkpoints were gained. [Cohort](targets.json) · [Checkpoint summary](checkpoint-summary.json) · [Corpus with per-frame measurements](corpus.json)

## Reproduction

Use the instrumented projectM reference for shader dumps. The native harness can log GL 0x500 during setup or before readback. The control checks validate the captured image contents.

```sh
python3 verification/classic/shader-parentheses/controls.py "$probed_reference" "$pack" "$work/controls"
cmp verification/classic/shader-parentheses/checks.json "$work/controls/checks.json"
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison shader-comma'
python3 verification/native/batch.py "$pack" "$reference" "$work/replay" \
  --baseline verification/classic/animated-darken/corpus.json --select 'Expected closing shader parenthesis'
python3 verification/native/closeout.py verification/classic/animated-darken/corpus.json "$work/replay"
```

The batch returns nonzero when selected originals still fail import. Inspect its ledger for each outcome before running closeout.
