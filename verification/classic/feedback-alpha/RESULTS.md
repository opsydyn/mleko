# MilkDrop feedback alpha

All 338 importable originals completed all five checkpoints in hardware Chrome against freshly captured projectM 4.1.3 references on the Apple M4 Pro. Of the 552 pinned originals, **221 match, 117 diverge and 214 fail import**. The change adds 43 full matches and retains all 178 previous full matches. Across 1,690 measured checkpoints, 1,363 pass, up from 1,181. There are 183 newly passing checkpoints and one newly failing checkpoint. [Full corpus ledger](corpus.json) · [Individual gains and losses](impact.json)

The lost checkpoint is frame 120 of *ORB - Acid Cycle [flexi composite]*. Its mean RGB error falls from 1.534 to 0.983 levels, while pixels above the channel-error threshold rise from 2.602% to 3.425%, exceeding the 3% limit. The preset already diverged at earlier checkpoints. A fresh replay of the unchanged build against the same native images reproduced its previous metrics at all five frames. The source of the remaining spatial differences is open. [Paired measurements](acid-cycle-120.json)

Of the four ORBs that motivated the change, *Lava Lamp* passes every checkpoint. *Temporal Rift* passes frames 1 and 30. *Dark Omen* and *Magma Pool* pass frame 1. *Acid Lamp* retains its existing full match. The promotion decision reflects the native alpha regressions, the 43 new full matches and retention of every previous full match, with the individual frame-120 loss recorded above.

Strict type checking, lint, formatting, dead-code analysis, the production build and 401 unit tests passed. The separate 60-test hardware suite passed with zero skips or retries. All eight corpus batches had zero skips, retries and infrastructure errors. Browser failures in those batches are recorded visual differences. [Verification record](checks.json)

## Regression fixtures

The hardware regression imports a black shape drawn with ordinary blending and a smaller additive shape. Their visible RGB cannot identify a bad alpha write on the draw frame. The programmable warp samples the stored alpha on the following frame and copies it to RGB. At frame 3, projectM and Mleko both return 191 levels beneath the ordinary shape and 207 in the overlapping region. The former Mleko build returned 128 and 64. [Programmable warp fixture](../../fixtures/feedback-alpha.milk)

During qualification the blend-only build exposed an independent alpha reset in the fixed-function warp. Native projectM multiplies RGB by decay and carries sampled alpha. In a second fixture, zero-initialized history yields alpha levels 64 and 80 after the two shapes. The fixed warp preserves both values on the next frame. Both fixtures use exact interior pixel assertions at 640 × 400 in hardware Chrome. [Fixed warp fixture](../../fixtures/fixed-warp-alpha.milk) · [Architecture decision](../../../docs/adr/0003-programmable-milk.md)

## Reproduction

Use the [pinned collection and comparison protocol](../RESULTS.md). Build the native reference with `verification/native/build.sh`. Its final line gives the executable path. The batch checks original hashes, runs both engines with the same synthetic 48 kHz stereo input and compares frames 1, 30, 60, 90 and 120. The qualification run partitioned the 338 imports into eight batches using this protocol. The following commands reproduce the comparison in a single batch.

```sh
python3 verification/native/batch.py "$presets" "$reference" "$newOutput" \
  --baseline verification/classic/volume-noise/corpus.json --full
bun run gpu
```

The corpus comparison exits nonzero when visual differences are measured. Inspect its ledger for the per-frame errors and foreground metrics. Every row with a visual outcome must have all five checkpoints.
