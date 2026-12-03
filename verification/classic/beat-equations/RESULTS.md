# Eight originals rejected at a split identifier

All eight pinned originals fail native preset load before frame 1. Their first shared failure is the second token in this numbered per-frame assignment (entry numbers vary by original).

```ini
per_frame_25=k1 =  is_
per_frame_26=beat*equal(index%2,0);
```

projectM's PresetFileParser inserts a newline between consecutive numbered values. The bundled EEL compiler reads two identifiers and reports `syntax error, unexpected VAR` in column 1 of the second entry. Widmo reports `Unexpected equation token beat` at the same token. The earlier assignments to the variable named beat compile successfully. The original frame block therefore yields no runtime register values in either engine. [Source hashes, exact line numbers and load outcomes](outcomes.json)

## Controls

For each original, run its actual frame-equation prefix ending at the last complete statement before the split. Independently run its full frame block with just the split identifier joined. Both evaluators start with fresh, zero-initialized local registers under the same deterministic inputs. Bass pulses every 19 frames, mid and treble are fixed, and time advances at 60 Hz. Compare beat, is_beat, index and k1 at each of 120 steps.

All **7,680 register comparisons** agreed exactly across the two controls and eight originals. Each joined block produced at least one nonzero k1. The evidence stores selected register rows in frame, beat, is_beat, index, k1 order. These are isolated evaluator traces; they do not represent audio playback from a rejected original.

The complete native renderer separately loaded the original bytes and a temporary control copy for each file. Moving the four letters across the boundary puts the newline between the completed identifier and the multiplication operator. Each control then loaded and produced native images at frames 1, 30, 60, 90 and 120. None of the originals reached those checkpoints.

## Ledger

Classify these eight as **both reject before render**, within the 80 Widmo import failures. The full rescan reproduced the hashes and import diagnostics for all 552 files. Zero originals became newly importable, so the visual replay set for this batch is empty. The measured corpus totals remain 384 five-checkpoint matches, 88 rendered differences and 80 import failures. The other 72 import failures are outside this audit. [Visual corpus ledger](../multi-images/corpus.json)

A regression covers the split identifier through the production importer and verifies a joined control with the newline before the operator. The implementation already preserved native token boundaries.

## Reproduction

Use the seeded projectM source, build directory and native reference executable produced by verification/native/build.sh. From the Widmo repository root:

```sh
cd verification/classic/beat-equations
clang++ -std=c++17 -I"$src/src/libprojectM/MilkdropPreset" \
  -I"$src/vendor/projectm-eval/projectm-eval/api" probe.cpp \
  "$src/src/libprojectM/MilkdropPreset/PresetFileParser.cpp" \
  "$build/vendor/projectm-eval/projectm-eval/libprojectM_eval.a" -o "$work/probe"
cd ../../..
bun verification/classic/beat-equations/compare.ts "$pack" "$work/probe" "$reference" > "$work/outcomes.json"
cmp verification/classic/beat-equations/outcomes.json "$work/outcomes.json"
```

The comparison checks every input hash and retains native render outputs in a fresh temporary directory. It fails if an original renders or a compared register differs.
