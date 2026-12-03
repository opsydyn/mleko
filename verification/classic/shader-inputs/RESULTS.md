# Shader inputs and packed matrices

This batch grew five-checkpoint coverage from 255 to 265 originals. It rescanned all 552 pinned sources and selected 45 with changed import outcomes or diagnostics. Sixteen now render, including ten that pass all five checkpoints and six that differ. Hardware Chrome completed all 80 new measurements on the M4 Pro. Of those, 61 meet the established image tolerances. Twenty-nine originals expose a further import diagnostic. The 395 prior imports emitted byte-identical stage shaders and retain their earlier measurements. [All 45 outcomes](cohort.json) · [Full corpus](corpus.json)

## What the controls measure

The [input fixture](../../fixtures/shader-inputs.milk) displays strips for the separate warp and composite preset-random values, packed Q lanes, four time-varying roaming vectors, sign, logarithm and the native header constants. The reference defines M_PI_2 as 2π and M_INV_PI_2 as its reciprocal. The reference harness seeds native shader randomness and advances time at 60 Hz. The random strips remain fixed across checkpoints while the four oscillator lanes follow their respective speeds and phases. [Native frame 1](1.png) · [Native frame 120](120.png)

The [matrix fixture](../../fixtures/shader-packed-matrix.milk) redeclares a global three-component variable as a two-component local. It constructs an asymmetric matrix from _qa and multiplies a vector on each side. Native RGB is (107, 158, 66) on the left and (66, 168, 158) on the right. The [write fixture](../../fixtures/shader-input-writes.milk) initializes every packed lane before writing through both spelling forms. Its second region widens a three-component lerp endpoint to four lanes and then selects the leading RGB. The optional WIDMO_SHADER_DUMP setting on the native verifier writes the transpiled warp.glsl and comp.glsl into an existing directory. This exposed the zero-filled fourth lane in the original Bubble Spinner shader. In shaders that partially assign a native uniform, the upstream transpiler can leave unassigned lanes uninitialized. Those values are outside this control. During original captures the native driver also warned about unloadable texture units and substituted zero samples. The retained metrics measure that reference run.

The production build, type checks, lint, formatting and dead-code analysis passed. All 411 unit tests and 73 hardware checks passed. The hardware suite and the separate original replay recorded zero skips or retries. [Verification record](checks.json)

## Prioritizing the next batch

Of 146 rendered originals still outside tolerance, 32 miss just one checkpoint. Eight miss frame 1, two miss frame 30, two miss frame 60, four miss frame 90 and sixteen miss frame 120. The next visual investigation can split these by failing checkpoint and compare the first divergent draw before choosing a shared renderer change. A shared failing checkpoint alone does not establish a shared cause. [Preset names and remaining import diagnostics](checkpoint-summary.json)

## Reproduction

The native harness qualifies each newly admitted original at frames 1, 30, 60, 90 and 120. Its comparison exits nonzero when visual differences remain. The closeout command uses the saved scan, cohort and replay ledger to produce a candidate corpus, checkpoint deltas and a list of single-checkpoint misses. It rejects incomplete replays, conflicting hashes and changed import outcomes without corresponding evidence. An early run with a GPU preparation error exercised that rejection. The command writes into the batch directory and leaves the baseline intact.

```sh
bun run test
bun run gpu
python3 verification/native/batch.py "$presets" "$reference" "$newOutput" \
  --baseline verification/classic/echo-alpha-orientation/corpus.json \
  --select 'Unsupported shader symbol (rand_preset|(slow_)?roam_(cos|sin)|_q[a-h]|M_PI(_2)?|M_INV_PI_2|sign|log)$'
python3 verification/native/closeout.py verification/classic/echo-alpha-orientation/corpus.json "$newOutput"
```
