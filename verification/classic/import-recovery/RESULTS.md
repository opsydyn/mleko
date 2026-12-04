# Recovery copies for the eleven rejected originals

A fresh full scan reproduced all 552 source hashes and all import diagnostics. Widmo imported 541 originals. Native projectM 4.1.3 also rejected the remaining eleven before producing a frame. The original-byte ledger therefore retains 497 matches, 44 visual divergences and 11 import errors. [Original load results](originals.jsonl)

All eleven recovery copies loaded in both engines. Hardware Chrome on Apple M4 Pro passed all 55 RGB comparisons against projectM rendering the same edited bytes at 640 × 400 with synthetic audio. The highest mean RGB error at a checkpoint was 0.8681 levels rounded upward. [Repaired hashes and five-checkpoint results](replay.json)

| Files | Edit | Interpretation |
| --- | --- | --- |
| Nine martin presets | Move the four letters `beat` to the end of the preceding numbered entry | Reconstitutes the preset's existing `is_beat` identifier |
| Unknown Power Source | Move `reb_Att` to the preceding entry after `t` | Reconstitutes the treble attenuation register `treb_Att` |
| Starover (Semicolon Mix) | Terminate `yspeed = yspeed - cy` with a semicolon | Experimental. The next line is then a standalone arithmetic expression. The original artist's intended Y-motion equation is unknown. |

## Reproduce

Run the following from the Widmo root with PACK pointing to the pinned directory containing Milkdrop-Original. OUT must be a fresh output path. The script checks every original hash and every expected boundary before writing copies. A negative control changed one byte of the final input and verified that recovery failed before creating OUT.

```sh
python3 verification/classic/import-recovery/recover.py "$PACK" "$OUT"
bun verification/native/scan.ts "$OUT" > recovered-scan.json
WIDMO_TEXTURE_DIR="$PWD/packages/widmo/assets" WIDMO_RGB_MASK=1 \
  bun verification/native/corpus.ts "$REF" --scan recovered-scan.json "$OUT"
```

Load any generated .milk file through the playground's existing picker or drop target. The normal importer continues to report the native-compatible diagnostic for the original bytes.

## Repair through the playground

Selecting or dropping an audited original now offers **Load repaired copy**. The active visual continues until the user accepts. Starover's button reads **Load repaired copy (experimental)** and its loaded name retains that distinction. Recognition uses the SHA-256 of the actual file bytes. A different selection clears the previous offer. Each repair is an in-memory copy.

On the integrated playground build, all 22 file-and-entry-point combinations passed. Every one of their 110 checkpoint measurements exactly reproduced the [previously recorded metrics](replay.json) for loading the repaired files directly. The copy generator also reproduced all eleven audited SHA-256 digests. Three further browser checks passed: a filename impostor, replacement of a pending offer by a one-byte edit, and accepting a repair on DJ deck B after its program was ready.

The UI test exercises both entry points independently for each original and compares frames 1, 30, 60, 90 and 120 with the native captures of the corresponding repaired file. To reproduce, use the reference manifest printed by the native capture above.

```sh
bun run build
WIDMO_REPAIR_PACK="$PACK" WIDMO_REPAIR_REFERENCE="$MANIFEST" \
  bunx playwright test -c apps/playground/playwright.config.ts repair.spec.ts
```
