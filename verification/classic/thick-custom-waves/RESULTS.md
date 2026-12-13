# Thick custom waveforms in the original collection

Mleko matched projectM at all five checkpoints for **18 of the 36 newly compared originals**. Flexi - meta4free and Tokyo corridor (shifter tumbling cubes remix) moved from visually different to matched. All 16 previously matching originals in the batch still passed. The other 18 rendered and differed at one or more checkpoints. Across these 36 originals, 121 of 180 checkpoint images passed all four tolerances.

| Five-checkpoint outcome | This batch of 100 | Entire collection before | Entire collection now |
| --- | ---: | ---: | ---: |
| Matched | 18 | 102 | 105 |
| Rendered with a visual difference | 18 | 83 | 80 |
| Import error | 64 | 367 | 367 |
| Browser or GPU preparation failure | 0 | 0 | 0 |

The third new collection match comes from [Acid Angel's prior 120-frame comparison](../acid-angel-wave-fix/RESULTS.md). Its five corresponding measurements are included in the ledger. The other 451 originals retain their prior records. The new matches measure the renderer at revision `ce28b5c` against the earlier ledger, which predates both the border and custom-waveform fixes. This batch does not isolate which change produced either new match.

## Evidence

The selector checked the original bytes against the pinned collection and found 101 presets with 185 qualifying waveform slots. A slot must have enabled and bDrawThick set and bUseDots clear. Disabled slots and point draws do not execute the four-copy line draw. The batch rescanned all 552 imports, verified membership and hashes, then tested the 100 selected originals remaining after Acid Angel. [Selected originals and slot indices](selected.json) · [Full compatibility ledger with checkpoint metrics and importer errors](corpus.json)

The hardware comparison used projectM 4.1.3 and Chrome WebGPU on Apple M4 Pro, a 640 × 400 viewport, identical deterministic stereo audio and frames 1, 30, 60, 90 and 120. A match requires mean absolute RGB error ≤3, at most 3% of pixels with channel difference above 16, and foreground precision and recall ≥0.90 where defined. The browser suite reported 18 passed, 18 failed on visual thresholds, zero skipped and zero flaky. All 36 yielded complete measurements. The native harness emitted its previously observed GL 0x500 messages on initialization and before the first default-framebuffer readback.

Native projectM completed 120 frames and yielded all five reference captures for each of the 64 originals blocked by Mleko at import. The ledger retains their Mleko import errors. [Native exit outcomes and all 320 checkpoint RGB digests](native-only.json)

Of the 64 first importer errors, 30 reference EEL expressions containing rand and 11 report a missing shader_body. A bounded next batch is to compare the evaluator's accepted rand arities and deterministic output with projectM, then rescan those 30 originals. Advancing the first diagnostic may reveal another unsupported construct.

## Reproduce

Use the [pinned original collection and native build](../RESULTS.md#reproduce-the-collection-run-on-macos). Run from the repository root with the preset root, native executable and fresh output directory:

```sh
dir=verification/classic/thick-custom-waves
base=verification/classic/warp-unit-zero/corpus.json
python3 "$dir/select-cohort.py" "$presets" "$base" > "$work/selected.json"
cmp "$work/selected.json" "$dir/selected.json"
python3 - "$presets" "$native" "$work/run" "$base" "$dir/selected.json" <<'PY'
import json, re, subprocess, sys
presets, native, output, baseline, selection = sys.argv[1:]
args = [sys.executable, "verification/native/batch.py", presets, native, output, "--baseline", baseline]
acid = json.load(open("verification/classic/acid-angel-wave-fix/sequence.json"))["name"]
for row in json.load(open(selection)):
    if row["name"] != acid:
        args.extend(["--select", "^" + re.escape(row["name"]) + "$"])
sys.exit(subprocess.call(args))
PY
```

The batch returns nonzero for recorded visual or import failures. Once run/ledger.json contains the completed comparisons, use the commands below to build the collection ledger and independently exercise the importer-blocked originals in projectM.

```sh
python3 "$dir/merge-ledger.py" "$work/run/ledger.json" > "$work/corpus.json"
cmp "$work/corpus.json" "$dir/corpus.json"
python3 "$dir/native-only.py" "$presets" "$native" "$work/run/cohort.json" "$PWD/packages/mleko/assets" > "$work/native-only.json"
```
