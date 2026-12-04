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
