# Split names: the eleven originals projectM rejects

Eleven originals end one numbered equation line partway through a name and start the next line with the rest of it. MilkDrop 2 joins a block's lines with nothing between them, so it reads one name. projectM 4.1.3 joins them with a newline, reads two names and rejects the preset. Widmo followed projectM, and offered a hash-pinned repaired copy of each in the playground. Widmo's importer now joins equation lines as MilkDrop 2 does, so the original files load as they are.

**All 552 originals now import, and all eleven match projectM at every checkpoint.** projectM cannot render the original bytes, so its reference for each is a copy with the split name whole on its first line. The ledger now records **550 matches, 2 visual divergences and no import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Measurements](measurements.json)

![Frame 60 of the eleven originals in Widmo](frame-60-originals.png)

_Frame 60 of the eleven originals as Widmo renders their original bytes, at half size. Left to right, top to bottom: Starover (Semicolon Mix), Unknown Power Source, Thinking about you, disco mix 1, fruit machine, liquid gold, purple pulsator, sparky caleidoscope, the Dome ps2, the Dome ps3 and the forge of Isengard._

## The split names

| Originals                                   | One line ends  | The next starts  | MilkDrop 2 reads |
| ------------------------------------------- | -------------- | ---------------- | ---------------- |
| Nine of _martin_'s presets                  | `k1 =  is_`    | `beat*equal(…`   | `is_beat`        |
| _Zylot & Idiot24-7 - Unknown Power Source_  | `above(Treb,t` | `reb_Att))))…`   | `treb_Att`       |
| _Rozzor & Neuro - Starover (Semicolon Mix)_ | `yspeed - cy`  | `yspeed + ydir…` | `cyyspeed`       |

`cyyspeed` is a name nothing else sets, so it reads as zero, and the line adds the acceleration to `yspeed`.

## MilkDrop 2's join

MilkDrop 2's `ReadCode` appends an internal control character after each numbered line. Before it compiles an equation block, `StripLinefeedCharsAndComments` drops each line's `//` comment and the control character itself. Consecutive lines therefore join with nothing between them. Shader text keeps its line ends. [MilkDrop 2 loader](https://github.com/projectM-visualizer/milkdrop2/blob/f05b0d811a87a17c4624170c26c93bac39b05bde/src/vis_milk2/state.cpp#L1526-L1551)

An [earlier round](../import-recovery/RESULTS.md) compiled those loader routines and found each original's equation block byte-identical to its repaired copy's. That round kept Widmo's importer on projectM's reading and added the repaired-copy offer instead.

## What changes for the other originals

Nothing. Each of the corpus's 3,655 equation blocks was tokenized both ways: joined with newlines, as before, and with nothing between its lines. Only eleven blocks differ, one in each of these originals, at one line boundary each. The other 541 originals compile to the same equations.

## Production change

In [legacy-preset.ts](../../../packages/widmo/src/legacy-preset.ts), an equation block's text is now each numbered line with its comment removed, joined with nothing between. Shader blocks still join with newlines.

A unit test covers four cases, and fails without the change:

- A name split across two lines is one name.
- A comment on an earlier line ends at that line.
- A space left before a comment still ends the name.
- A shader comment still stops at the end of its line.

It replaces a test that pinned projectM's reading.

## projectM as the reference

projectM still cannot load these files, so [corpus.ts](../../native/corpus.ts) now hands it a copy whenever a preset splits a name: [joined-lines.ts](../../native/joined-lines.ts) moves the rest of the name up to the line it started on. Widmo is always given the original file. The ledger marks such a row `nativeSource: joined-lines`.

For all 552 originals the tool's output was compared with the copies the earlier round audited. It leaves 541 unchanged, and its copy of each of the eleven is byte-identical to the audited one.

## Fixture

The [fixture](../../fixtures/split-name.milk) is _martin - the Dome ps3_, unchanged. A browser test loads it and compares frame 30 with [projectM's](fixture/30.png) frame of the joined copy, requiring every pixel to be equal. Without the change the preset does not load.

A second browser test loads a three-line preset with a split name and requires that it load with no repair offered. It replaces the tests of the repaired-copy offer, which these files no longer reach.

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The eleven were replayed at frames 1, 30, 60, 90 and 120. All 55 checkpoints pass, 10 of them byte-identical, with a largest mean RGB error of 0.0041. [Replayed originals](affected.json)

| Measure                                    |       Before |        After |
| ------------------------------------------ | -----------: | -----------: |
| Originals that import                      |          541 |          552 |
| Originals matching at all five checkpoints |          539 |          550 |
| Visual divergences                         |            2 |            2 |
| Import failures                            |           11 |            0 |
| Passing checkpoints gained or lost         |            — |      +55, −0 |
| Byte-identical checkpoints                 | 1141 of 2705 | 1151 of 2760 |
| Mean RGB error over all checkpoints        |     0.007435 |     0.007295 |

| Original                                    | Worst checkpoint |
| ------------------------------------------- | ---------------: |
| _martin - liquid gold_                      |           0.0041 |
| _martin - purple pulsator_                  |           0.0037 |
| _martin - Thinking about you_               |           0.0005 |
| _martin - disco mix 1_                      |           0.0004 |
| _martin - the forge of Isengard_            |           0.0003 |
| _Zylot & Idiot24-7 - Unknown Power Source_  |           0.0002 |
| _martin - fruit machine_                    |           0.0002 |
| _martin - the Dome ps2_                     |           0.0002 |
| _martin - the Dome ps3_                     |           0.0001 |
| _Rozzor & Neuro - Starover (Semicolon Mix)_ |           0.0001 |
| _martin - sparky caleidoscope_              |         0.000005 |

## What remains

- **The repaired-copy offer.** The playground's **Load repaired copy** offer is keyed to these eleven files' hashes, and they now load directly, so it can no longer appear. Its code is still in the playground.
- **A block that fails to compile.** MilkDrop 2 leaves such a block empty and still loads the preset. Widmo and projectM reject the preset. No original needs this.
- **Line ends.** Widmo trims each numbered line before joining. Whether MilkDrop 2 keeps a trailing space was not checked; no original's reading depends on it.

## Next difference

The motion-vector coverage that kept _ORB - Inferno_ and _ORB - Quicksand_ from matching was taken up next. The reference GPU interpolates a smooth line's own position across a quad and measures each pixel's distance from it. Widmo now draws that quad on projectM's rows and computes each vector's start on the CPU. _Quicksand_ now matches, and _Inferno_ fails only at frame 120. [The position a smooth line interpolates](../inferno-line-plane/RESULTS.md)

## Reproduce the comparison

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/derivative-line-rows/corpus.json
python3 verification/native/closeout.py verification/classic/derivative-line-rows/corpus.json "$BATCH"
```

With that baseline the batch selects the eleven itself, because their import outcome changed.
