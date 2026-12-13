# Recovery of the eleven rejected originals

> **Superseded on 10 December 2026.** Mleko's importer now joins equation lines as MilkDrop 2 does, so the eleven originals load as they are and the repaired-copy offer no longer appears. The repair tests named under Reproduce were replaced. [The eleven originals projectM rejects](../split-names/RESULTS.md)

All eleven audited originals now have a verified **Load repaired copy** path in the playground. Selecting or dropping an original offers an in-memory copy identified by SHA-256. The original file stays intact. The unchanged files also fail to load in projectM 4.1.3. [Native diagnostics](originals.jsonl)

MilkDrop 2 removes its internal separator when joining numbered equation lines. This restores `is_beat` in nine martin presets, `treb_Att` in Unknown Power Source and the single identifier `cyyspeed` in Starover. The previous experimental semicolon in Starover produced different equation text and different reference images at frames 30, 60, 90 and 120. [MilkDrop 2 loader implementation](https://github.com/projectM-visualizer/milkdrop2/blob/f05b0d811a87a17c4624170c26c93bac39b05bde/src/vis_milk2/state.cpp#L1526-L1551) · [Historical semicolon replay](replay.json)

We compiled the upstream loader routines and compared the affected equation block from each original with the corresponding recovered block. All eleven comparisons were byte-identical. We then gave projectM the original loader's equation text in one numbered entry and compared its output with a separate projectM capture of the recovered file. All 55 native images were byte-identical across frames 1, 30, 60, 90 and 120 at 640 × 400 with synthetic audio. This verifies the legacy source interpretation and its rendering in projectM. The original Windows renderer was outside this run. [Loader harness](legacy-equations.py) · [Equation digests](legacy-equations.json)

Hardware Chrome passed 25 repair tests. All eleven originals passed on both picker and drop, covering 110 visual comparisons against the native references. The suite also exercised an impostor filename, a stale repair offer and deck B. [Reference image hashes and UI measurements](legacy-replay.json)

## Reproduce

Use the pinned MilkDrop 2 source revision named in the harness, the original preset pack, fresh output directories and the project's native projectM reference executable. Set MANIFEST to the oracle capture manifest printed by the capture command.

```sh
python3 verification/classic/import-recovery/recover.py "$PACK" "$COPIES"
python3 verification/classic/import-recovery/legacy-equations.py "$MILKDROP2_SOURCE" "$PACK" "$COPIES" "$PROOF"
MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" MLEKO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$REF" "$PROOF"/oracle/*.milk
MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" MLEKO_CAPTURE_ONLY=1 bun verification/native/corpus.ts "$REF" "$COPIES"/*.milk
bun run build
MLEKO_REPAIR_PACK="$PACK" MLEKO_REPAIR_REFERENCE="$MANIFEST" bunx playwright test -c apps/playground/playwright.config.ts repair.spec.ts
```
