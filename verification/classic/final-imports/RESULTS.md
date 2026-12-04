# The final 18 import failures

Seeded projectM 4.1.3 rendered seven of the 18 originals that Widmo previously rejected. Widmo now imports all seven. On Apple M4 Pro, five passed every checkpoint at 640 × 400 using the synthetic audio fixture. Native preset loading failed for the other eleven. They retain their import-error classification. Across the pinned 552 originals there are 495 matches, 46 visual divergences and 11 import errors. [Corpus with per-frame measurements](corpus.json)

| Newly importable original | Behavior exercised | Passing frames out of 1, 30, 60, 90, 120 |
| --- | --- | --- |
| Geiss – Blur Mix 3 | Raw blur texture lookup | All five |
| Geiss – Drop Shadow 1 | Shader frame number | All five |
| ORB – Starfish | Block-local counted loop | All five |
| martin – funky illusions | Native composite fallback on integer assignment | All five |
| martin – shiny tunnel | Unused integer-vector local | All five |
| Stahlregen + Flexi – dots (layered) | Native composite fallback on an empty filtered random texture slot | 1, 120 |
| martin – gentle happiness | Unused integer-vector local | 1 |

The scan checked the SHA-256 of each original against the previous ledger. The independent native audit reproduced all 35 native frame hashes in the seven later comparisons. Ten previously imported controls also passed all five checkpoints. Across the 17 rendered originals the cohort gained 28 passing checkpoints and lost zero. A second Chrome replay reproduced all 85 sets of per-frame metrics. Other ledger rows retain their prior measurements. [All 28 outcomes](cohort-outcomes.json) · [Native results for all 18](native-imports.jsonl) · [Aggregate transitions](checkpoint-summary.json)

## Reference behavior

Raw blur lookups expose the stored RGBA values. The existing GetBlur helpers apply the blur range transform. The shader frame counter starts at zero. The cells image in the pinned texture directory is 256 × 256. The counted-loop change supports flat literal loops with a scoped counter and up to 32 iterations. An unused integer-vector local is discarded after validating its initializer.

The native stage audit identifies two separate reasons for selecting the default composite. In *funky illusions*, the generated GLSL assigns a floating-point product of comparison results to an integer. OpenGL rejected that assignment at line 116. In *dots (layered)*, the filtered random slot has no eligible texture in the pinned directory. The reference default composite samples the main texture. Playback with a different texture collection can exercise a different path. [Native fallback log](../remaining-originals/native-fallbacks.jsonl)

The two authored controls retain native images for every checkpoint. One assigns the product of two comparisons to an integer and has a solid-color warp so the fallback is visible. The second encodes frame and cells dimensions in separate RGB lanes. At the native center the red lane reads 0, 58, 118, 177 and 237. Both dimension lanes read 128 at all five checkpoints. Both WebGPU fixtures had zero mean RGB error at every checkpoint. [Fixture measurements](fixture-metrics.json) [Integer assignment reference](composite-int-product) · [Frame and dimensions reference](shader-frame-cells)

## Reproduction

From the repository root, set PACK to the pinned preset directory, REF to the seeded native reference executable, BASE to verification/classic/distant-history/corpus.json and OUT to a fresh output directory. Run the native audit and then replay the original failures and prior controls.

```sh
python3 verification/classic/remaining-originals/reference-audit.py "$PACK" "$REF" "$BASE" native-audit.jsonl
SELECT=$(python3 -c 'import json,re; names=json.load(open("verification/classic/final-imports/prior-controls.json"))+[r["name"] for r in map(json.loads,open("native-audit.jsonl"))];print("^(?:"+"|".join(map(re.escape,names))+")$")')
python3 verification/native/batch.py "$PACK" "$REF" "$OUT" --baseline "$BASE" --select "$SELECT"
python3 verification/native/closeout.py "$BASE" "$OUT"
```

The batch returns a failing status for measured divergences and import errors. Closeout requires five measured checkpoints for every rendering original. The visual gate allows mean RGB error up to 3, up to 3% of pixels differing by more than 16 in any channel, and active-mask precision and recall of at least 0.9.
