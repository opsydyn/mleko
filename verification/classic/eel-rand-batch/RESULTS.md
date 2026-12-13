# Visual qualification of the 56 pending EEL rand originals

Twenty originals matched projectM at all five checkpoints. Thirty-five rendered with at least one visual difference. One imported but failed GPU shader preparation. This resolves the entire [pending list](../eel-rand/pending-imports.json) at Mleko revision `db29f57`. [Every preset outcome and frame measurement](corpus.json)

| Outcome | New batch | Full collection after merging |
| --- | ---: | ---: |
| Matched all five checkpoints | 20 | 130 |
| Rendered with measured differences | 35 | 123 |
| GPU preparation failure | 1 | 1 |
| Import error | 0 | 298 |
| Pending comparison | 0 | 0 |
| Total | 56 | 552 |

ProjectM produced all 280 reference images. Mleko rendered 275 corresponding images, of which 168 passed all four tolerances. Every rendered original passed frame 1. Frame 90 had the most failures, with 31 of 55 images outside tolerance. Three originals missed only one checkpoint: *Mstress & Zylot - Acid UFO* at frame 90, *Unchained - In Memory Of Peg* at frame 120, and *yin - 290 - Sonic brainstorm* at frame 30.

*Flexi - gold plated maelstrom of chaos* produced five native captures but no Mleko image. Chrome rejected a multiplication of vec3<f32> by vec2<f32> at generated WGSL line 68. An isolated retry reproduced the compiler error. Its ledger row preserves the diagnostic. The next bounded renderer investigation is to isolate that mixed-width expression, verify projectM's component conversion with a small fixture, and qualify the original at the same checkpoints.

The hardware Chrome batch reported 20 passes, 36 failures, zero skipped and zero flaky cases. The failures consist of the 35 image mismatches and the shader error above. The build, type checking, linting, formatting, dead-code checks and 289 unit tests passed. The native harness emitted its previously recorded GL 0x500 startup/readback messages. The new evidence covers five images per rendered preset on one Apple M4 Pro with synthetic audio.

## Reproduce

Use Mleko revision `db29f57`, the [pinned original collection and projectM reference build](../RESULTS.md#reproduce-the-collection-run-on-macos), and a fresh output directory. The preceding ledger marks exactly the [56 selected originals](../eel-rand/pending-imports.json) as pending. From the repository root run:

```sh
python3 verification/native/batch.py "$presets" "$native" "$work/rand-batch" \
  --baseline verification/classic/eel-rand/corpus.json
```

The runner verifies all 552 filenames and SHA-256 digests, rescans imports, renders each selected original in a fresh native process and compares it in a fresh hardware Chrome page. Runs use the same deterministic 48 kHz stereo input and a 60 Hz logical clock. At 640 × 400 and DPR 1, the comparisons cover frames 1, 30, 60, 90 and 120. A checkpoint passes with mean absolute RGB error ≤3, at most 3% of pixels differing by more than 16 in any channel, and foreground precision and recall ≥0.90 where defined. A preset must pass every checkpoint to qualify.

A nonzero batch exit preserves visual failures. Inspect ledger.json alongside browser.json. The collection ledger replaces only the 56 pending records from the previous ledger. All 496 other rows retain their earlier evidence.
