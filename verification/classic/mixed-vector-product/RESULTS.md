# Mixed-width shader arithmetic in Flexi's gold plated maelstrom

The original now renders in hardware Chrome. It passes the existing projectM limits at frames 1, 30, 60 and 90. At frame 120, 5.726% of pixels differ by more than 16 RGB levels, above the 3% limit. Mean RGB error at that frame is 2.634 levels, foreground precision is 0.99979 and recall is 0.99988. The original moves from GPU preparation failure to visual divergence. [Native frame 120](native-120.png) · [Mleko frame 120](mleko-120.png) · [Compatibility ledger](corpus.json)

The warp shader multiplies the three channels of a noise sample by the two reciprocal dimensions in texsize.zw. Even though the author later multiplies this term by zero, the intermediate operation needs a valid GPU type. The translator now resolves widths at each arithmetic operator in precedence order. For two vectors it selects their common leading lanes, and for a scalar and vector it retains the vector width.

The [control preset](../../fixtures/mixed-vector-product.milk) makes the mixed product visible in the final image. It reverses the operand order, changes the selected channels with a swizzle and combines multiplication with addition and explicit grouping. At 640 × 400 the native first frame had corner RGBs (26, 0, 57) and (89, 178, 57). Before the fix, the control failed shader preparation on vec3 times vec2. After the fix, all five control images matched native RGB byte-for-byte. [Measurements](control.json)

All 552 source digests were checked against the preceding ledger. Comparing generated stage code or importer diagnostics before and after the change found only Flexi's original affected. Its checkpoint measurements were refreshed and all other ledger records carried forward. Type checking, linting, formatting, dead-code checks and 289 unit tests passed. The hardware suite reported 30 passing cases and one visual failure, the frame-120 comparison above.

## Reproduction

Use the [pinned original collection and native build](../RESULTS.md#reproduce-the-collection-run-on-macos), projectM 4.1.3, 640 × 400 and deterministic stereo audio. Run the retained mixed-vector-product hardware test after building the playground. To compare Flexi's original, run the following against the prior ledger, which holds its digest and previous GPU failure:

```sh
python3 verification/native/batch.py "$presets" "$native" "$work/mixed-vector-product" \
  --baseline verification/classic/eel-rand-batch/corpus.json \
  --select 'Flexi - gold plated maelstrom of chaos'
```

The native process completed 120 frames on Apple M4 Pro. In addition to the previously observed GL 0x500 startup/readback messages, the driver reported an unloadable texture on unit zero and use of a zero texture for the original. The captures retain that behavior. A useful follow-up is to compare the incoming feedback, warp and composite images at frame 120 before attributing the remaining color difference to a particular pass.

The [frame-120 matched-input replays](../flexi-frame-120/RESULTS.md) isolate the contributions of incoming history, warp, blur and composite textures.
