# Shader declarations in the original collection

All 63 originals reporting “Expected a MilkDrop shader_body” had an entry point. The old grammar also used this diagnostic for syntax before and inside the body. Across 89 affected warp and composite stages, 47 presets contained outer float declarations, 29 nested blocks or initializers, four preprocessor directives, three block comments and two array declarations. These counts overlap. The nested group includes loops in 17 presets, matrix initializers in ten and conditionals in five. [Per-preset classification](forms.json)

The translator now accepts uninitialized float and vector globals in its single-entry-point subset, interleaved sampler declarations, comma-separated uninitialized variables and block comments. The variables become invocation-local WGSL variables. Each declarator consumes one of the 256 available statements. The translator diagnoses unsupported preprocessor and nested constructs. The first hardware run revealed four vector/scalar pow errors and one scalar swizzle error. Both have retained translator tests. The [authored fixture](../../fixtures/shader-declarations.milk) exercises declarations in both stages, a comma-separated list and a channel swap. It passes the existing native-image limits at all five checkpoints.

Eight of the 63 originals now import. A ninth, *Geiss - Skin Dots Multi-layer 3*, previously stopped at a comma declaration inside the body. All nine produced five measured frames in hardware Chrome. *Flexi + Rovastar - landing on Fractopia* meets every limit. The other eight diverge. Compare its [native frame 120](fractopia-native-120.png) with [Widmo frame 120](fractopia-widmo-120.png). The full ledger records 133 matched, 130 diverged and 289 import errors. All 552 source digests were verified and generated shader code was checked against the previous revision for previously importable presets. Their outcomes are carried forward. [Per-original outcomes and measurements](corpus.json)

All 292 unit tests, type checking, lint, formatting and dead-code checks passed. Of 41 hardware browser cases on Apple M4 Pro, all 32 standard cases and one external original passed. The eight external visual differences caused the comparison command to exit nonzero. Zero cases were skipped. The native build emitted its previously observed OpenGL 0x500 and unloadable-texture warnings. One exploratory fixture containing the literal entry-point marker inside a comment triggered a native shader syntax error. The retained fixture uses an ordinary block comment. Native preprocessing of entry-point markers embedded in comments remains a known difference.

## Reproduction

Use the [pinned collection, native projectM 4.1.3 build and comparison setup](../RESULTS.md#reproduce-the-collection-run-on-macos). The prior ledger supplies the original diagnostics and preset digests. The batch automatically selects newly imported originals and changed diagnostics outside the named group.

```sh
bun verification/classic/shader-declarations/classify.ts "$presets" verification/classic/blur-normalization/corpus.json
python3 verification/native/batch.py "$presets" "$native" "$output" \
  --baseline verification/classic/blur-normalization/corpus.json \
  --select 'Expected a MilkDrop shader_body'
```

The next largest diagnostic is the shader symbol aspect in 42 originals, including 22 from the classified group. Compare its warp and composite values at landscape and portrait resolutions before replaying that cohort.
