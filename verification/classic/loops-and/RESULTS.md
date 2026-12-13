# Counted shader loops and EEL ampersand

| Work receipt | Outcome |
| --- | --- |
| Result | complete |
| Claim | 45 additional originals import. The updated corpus has 371 five-checkpoint matches. |
| Evidence | Native GLSL, direct EEL register capture, exact hardware fixture and 2,280 ordinary checkpoint comparisons. |
| Remaining uncertainty | 85 originals render outside the visual thresholds, and 96 still fail import. |
| Next | Audit native texture resolution and binding for 15 missing-texture and eight multiple-image diagnostics. |

## Ordinary replay

| Cohort | Files | New imports | Five-checkpoint matches | Passing checkpoints | Still blocked |
| --- | ---: | ---: | ---: | ---: | ---: |
| Counted-loop originals | 23 | 17 | 9 | 51 | 6 |
| Single-ampersand originals | 19 | 19 | 16 | 87 | 0 |
| Other originals using the new shader operations | 9 | 9 | 4 | 22 | 0 |

All 456 importable originals were replayed in one hardware comparison. 2,010 of 2,280 checkpoints passed. All 411 prior imports reproduced every recorded checkpoint metric. The new imports added 160 passing checkpoints and 29 five-checkpoint matches. All 85 comparator failures have five completed measurements. There were no skipped cases or infrastructure failures in the final replay. The ledger now records **371 matches, 85 rendered divergences and 96 import failures**. [Per-original cohort outcomes](targets.json) · [Full corpus](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

Of the 45 new imports, 43 native references have spatial variation at one or more standard checkpoints. All five native images for *Crystal Ball (Many Visions Mix)* are black. All five for *violet flash* are spatially uniform. The per-original results identify this limitation.

Type checking, lint, formatting, dead-code analysis, the production build, 417 unit tests and 80 ordinary hardware browser tests passed. A shader-module preflight caught three validation errors during development. The final production build compiled the new modules and the ordinary replay ran the actual draws. Recommendation: merge.

The six loop originals still blocked by another diagnostic are:

- martin - fruit machine — per_frame: Error: Unexpected equation token beat.
- martin - gentle happiness — Unsupported shader statement int2 k1 = (texsize.xy*uv)%2.
- martin - ghost city — Duplicate shader variable uv3.
- martin - jellyfish dance — Unsupported shader declaration .
- martin - no religion — Multiple named images in one shader are unsupported.
- martin - sparky caleidoscope — Unsupported shader declaration float2x2 rota = float2x2(.7,.7,-.7,.7).

## Shader loops

In the pinned projectM 4.1.3 GLSL dumps, both *martin – crystal palace* and *Goody + martin – crystal palace – Aqua Lumens* use a float counter starting at zero. The integer upper bounds are 3 and 14 respectively. The GPU casts the bound to float in the inclusive comparison and in the division `n/anz`. The counter increments at the end of each iteration. These shaders therefore make four and fifteen iterations. [Native GLSL observations](controls.json) The *martin – gentle happiness* dump instead uses an integer counter and integer upper bound. Its expression `6.28*n/anz` promotes both operands through the preceding float multiplication.

The retained [arithmetic fixture](../../fixtures/bounded-loop-types.milk) runs both counter types up to 3. The integer quotients sum to 1, the float quotients sum to 2, and the final counter is 4. Encoding those results in RGB yields (64, 128, 128) in native OpenGL and WebGPU. All five hardware checkpoint images agreed exactly. [Reference images](fixture/1.png)

The importer proves literal start and end values, a straight-line body and a final unconditional unit increment. It permits at most 32 iterations per loop. It rejects a dynamic bound, a bound invalidated by redeclaration, an interior write to either control, or a missing final increment. A local integer uses WGSL i32. The expression translator promotes mixed operands and converts comparisons to numeric masks. In *Aqua Lumens*, native scalar normalization yields −1 for a negative input and +1 at zero. In *Ocular Anima*, reversed literal clamp bounds return the high argument on the reference GPU. *Flowercraft* writes its local interpolated hue input. Those three forms were checked after the loop construct first passed import.

## Single ampersand in EEL

projectM’s expression guide describes a bitwise operator. The bundled executable’s scanner instead maps the single ampersand character to its remainder token. Mleko now sends both spellings through its existing remainder evaluator. This is scoped to the pinned projectM dialect.

| Native equation | Result |
| --- | ---: |
| `7 & 3` | 1 |
| `-7.9 & 3.4` | −1 |
| `7 & 0` | 0 |
| `1 + 7 & 3` | 2 |
| `2 * 7 & 3` | 2 |
| `8 & 3 & 2` | 0 |

The [native fixture](../../fixtures/eel-ampersand.milk) writes q1 through q6. The regression reads the same registers through the production preset evaluator. These cases distinguish remainder, integer truncation, precedence and left associativity. Double ampersand remains a separate token sequence and is rejected.

## Reproduction

Start with the [pinned collection and seeded native comparator](../RESULTS.md#reproduce-the-collection-run-on-macos). Set MLEKO_SHADER_DUMP to a private output directory for each target to inspect the generated GLSL. For the EEL fixture apply the [native register trace](../rotation-q/native.patch) to the seeded comparator and set MLEKO_Q_TRACE to the output file. Read six little-endian doubles beginning at byte 72 of its first record.

The 411 prior imports used their retained native reference images. Capture fresh reference images for each newly admitted original with verification/native/corpus.ts. Set MLEKO_TEXTURE_DIR to packages/mleko/assets. Combine the manifests, verify the source hashes against the scan, build the production playground and run its native comparison suite with MLEKO_RGB_MASK=1. The suite checks frames 1, 30, 60, 90 and 120 on hardware Chrome. Keep unchanged import failures in the ledger. For a fresh all-original native capture and replay, the batch entry point is:

```sh
python3 verification/native/batch.py "$PRESETS" "$REFERENCE" "$NEW_OUTPUT_DIRECTORY" --full
```

The comparator's exit status includes visual failures. The ledger requires complete frame measurements for every imported source. GPU-module validation and fixture readbacks run on the Apple M4 Pro at 640 × 400 using the existing thresholds.
