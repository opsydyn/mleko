# Shared causes in the remaining originals

On the pinned 552-original corpus, Mleko imports 534 and matches 485 at frames 1, 30, 60, 90 and 120. The reference is seeded projectM 4.1.3 with the synthetic audio fixture, rendering at 640 × 400 on an Apple M4 Pro. [Current ledger](corpus.json) · [Previous ledger](../warp-domain/corpus.json)

| Starting group | Matched after replay | Visually different | Import failed |
| --- | ---: | ---: | ---: |
| 431 previously matching | 431 | 0 | 0 |
| 54 previously different | 13 | 41 | 0 |
| 67 previously rejected on import | 41 | 8 | 18 |

## How the batches were selected

We ran all 67 rejected imports in the native executable first. It rendered 56 through frame 120 and rejected 11 during preset loading. A separately instrumented run logged native warp and composite shader fallback for all 121 outstanding originals. Six loaded a fallback stage. The fallback probe records stage loading on the first frame. Each five-checkpoint audit records the SHA-256 of the original preset and native frame bytes. All 250 repeated native checkpoint captures for the newly accepted cohort reproduced their audit hashes. [Native import results](native-imports.jsonl) · [Native stage results](native-fallbacks.jsonl)

| Hardware replay | Originals rendered | Passing checkpoints gained | Lost |
| --- | ---: | ---: | ---: |
| All prior divergences, changed stage descriptors and new imports | 143 | 194 | 0 |
| Counted loops, equation costs, variable scope and scalar parsing | 25 | 70 | 0 |
| Native fallback for flat scalar initializers in vector arrays | 3 | 15 | 0 |

The three runs measured 161 distinct originals. Earlier measurements carry forward for the remainder. Passing requires mean absolute RGB error at most 3, at most 3% of pixels beyond the 16-level threshold and active-mask precision and recall of at least 0.9 where defined. Each of the 54 prior visual failures received a fresh hardware comparison. [First replay](full-replay.json) · [Second replay](second-replay.json) · [Third replay](third-replay.json)

## Renderer and importer decisions

- projectM's HLSL-to-GLSL generator applies absolute value to the input of square root, inverse square root and logarithm, and to the base of power. Mleko now applies those rules during shader translation. This is separate from EEL equation math. The native negative-input fixture produced RGB (128, 32, 128) on its left and (177, 32, 128) on its right. Hardware WebGPU passed all five frames. [Checkpoint metrics](intrinsic-domain-checkpoints.json) · [Fixture](../../fixtures/shader-intrinsic-domains.milk)
- The importer preserves first-key precedence, evaluates discarded EEL expressions in sequence, and charges equation evaluation against an operation budget. Independent limits bound parser size, statement count, loop iterations and total per-frame work. The shader translator handles the measured literal preprocessor branches, sampler aliases, local declarations, and ascending and descending counters.
- In *The Shakes*, native sampler-declaration removal consumes the next declaration after a line comment ending in “sampler”. The native composite then falls back to a main-texture sample. The corrected original passes all five checkpoints.
- For *Planetary Alignment*, *Sandblade* and *Quicksand Lab*, the native generator emits a GLSL vector-array constructor with scalar arguments. Native OpenGL rejects it and projectM selects its stage fallback. Mleko recognizes the verified literal-initializer form and follows the corresponding warp or composite path. All three originals pass all checkpoints. A regression keeps vector-valued constructors outside that specific fallback.

## Remaining work

Seven import failures have a working projectM render target. Two share an integer-vector declaration. The others reach raw blur sampling, a frame uniform, a typed shader loop, a filtered random sampler, or a shader-function declaration. The other 11 fail in projectM's equation parser too.

Of the 49 visual failures, nine miss a single checkpoint. The archived draw census provides first-difference candidates for 30, including nine shape draws, eight composites and seven warps. Its evidence predates this batch. The other 19 need a first-draw capture. Replaying the eight composite cases with identical incoming history is a bounded next test for a shared renderer difference. [Remaining originals, checkpoints and archived draw evidence](remaining.json)

## Reproduction

Run the following from the Mleko repository root. The ledger check is portable and requires only Python. A fresh full replay needs the pinned preset checkout, the native reference executable, Chrome and hardware WebGPU. The replay command reports measured divergences through its exit status.

```sh
python3 verification/classic/remaining-originals/verify.py
python3 verification/native/batch.py "$PRESET_PACK" "$PROJECTM_REFERENCE" "$NEW_OUTPUT" --full
python3 verification/native/closeout.py verification/classic/remaining-originals/corpus.json "$NEW_OUTPUT"
```

For the native rejection audit, pass the preset directory, reference executable, previous corpus ledger and a new JSONL path to [reference-audit.py](reference-audit.py). To reproduce the stage audit, apply [the diagnostic-only patch](fallback.patch) to the pinned projectM source, rebuild the reference library, and run [fallback-audit.py](fallback-audit.py) with the same arguments. The stage list is generated from native exception handlers. The original shader selection and draw paths are preserved.
