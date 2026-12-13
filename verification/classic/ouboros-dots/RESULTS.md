# Ouboros and custom-wave dot cells

The main image of *Stahlregen + Geiss + Martin - Ouboros (Metal Finish 2)* now matches projectM 4.1.3 byte for byte at frame 2 on the Apple M4 Pro. projectM moves every waveform dot to a measured cell, and Mleko already did this for classic waves but not for custom waves. Some *Ouboros* spiral dots therefore drew one row higher than projectM. Replaying the 72 renderable originals with an enabled custom-wave dot slot gained 6 checkpoints and lost none. *Hexcollie + Flexi - Faceless Frog [rmx]* and *martin - moonlight splash* now match at all five. The ledger records **516 matches, 25 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frames diverged

After the [comment-blur correction](../ouboros-blur/RESULTS.md), frame 2 was the first frame where projectM draws the overlays. The pass-through copy of the preset replaces the composite with `ret = tex2D(sampler_main, uv).xyz;`, so the output shows the main image. Its sampling shows each one-pixel dot as a 2×2 block. At frame 2, 26 pixels differed, in six places. Each was a dot of custom wave 1 that Mleko drew one row above projectM’s. That wave draws 923 dots: its 462 samples and a smoothed point between each pair. Frame 1 matched, because both renderers hide that frame’s overlays.

![Native, Mleko before and Mleko after, around one dot at frame 2](frame2-dot.png)

*Pixels x 196–213, y 70–81 of the frame-2 main image, magnified 16 times and brightened. Left to right: projectM, Mleko before the change, Mleko after it.*

Applying the classic dot cell rule to custom-wave dots made frame 2 match in every RGB byte. It also lowered the main image’s mean RGB error at every sampled frame through frame 120. [Frame-2 pixels and main-image controls](trace.json)

## projectM’s rule

projectM draws classic and custom-wave dots as one-pixel `GL_POINTS`. The [spiro dot trace](../spiro-point-cells/RESULTS.md) measured where the reference driver puts them. A dot’s position snaps to 1/256 pixel. A dot then on a column boundary covers the column to its left, and one on a row boundary covers the row below it in the image. Mleko moved classic dots to that cell in the vertex shader but excluded custom waves. WebGPU on the same machine covers the row above, so custom-wave dots on a row boundary drew one row too high.

## Production change

Custom-wave dots now take the same cell step as classic dots. Line strips and derivative waves are unchanged. [Geometry stage](../../../packages/mleko/src/legacy-gpu.ts)

## Regression fixture

The [fixture](../../fixtures/custom-dot-cells.milk) draws four white custom-wave dots and clears the warp every frame. One dot sits near a column boundary, one near a row boundary and two near both. Each dot lies 0.001 pixel to one side of its boundary before frame 45, 0.001 pixel to the other side until frame 75 and on it until frame 105. After that it lies 0.003 pixel away, outside the snapping range. projectM put each dot in the same cell for the first three offsets, as the rule predicts, and moved it at the fourth.

Without the change, three dots drew one row higher at frames 1, 30, 60 and 90, so 12 pixels differed at each. Frame 120 matched. The retained comparison’s tolerances passed those frames, so this fixture also requires every RGB byte to equal projectM’s. With the change, all five checkpoints match exactly. [Fixture measurements](fixture-metrics.json)

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. 73 originals have an enabled custom-wave slot with `bUseDots` set. One of them fails original-byte import. Fresh projectM references were captured for the other 72, and each was replayed at frames 1, 30, 60, 90 and 120. [Replayed originals and dot slots](affected.json)

| Original | Before | After |
| --- | --- | --- |
| Hexcollie + Flexi - Faceless Frog [rmx] | passes frames 1, 30 and 60 | all five |
| martin - moonlight splash | passes frame 1 | all five |
| Stahlregen + Geiss + Martin - Ouboros (Metal Finish 2) | passes frames 1 and 90 | passes frames 1 and 90 |
| shifter - liquid circuitry | passes frames 1 and 30 | passes frames 1 and 30 |
| yin - 300 - Daydreamer | passes frames 1 and 30 | passes frames 1 and 30 |
| 67 others | all five | all five |

Of the 360 replayed checkpoints, mean RGB error fell at 275 and was unchanged at 85, including all five checkpoints of four originals. It rose at none. Across the 72 originals it fell from 0.268 to 0.147. At frame 30, *moonlight splash* fell from 9.88 to 0.44.

## Next difference

Over 120 consecutive frames, *Ouboros* now passes 55 frames instead of 46. Its first failure moves from frame 28 to 30. The same two checkpoints, frames 1 and 90, pass as before.

Two smaller differences remain. In the original, frame 2 now differs at 23 pixels instead of 66, each by one or two levels of green. The main image matches, so these arise in the composite, which takes local gradients of the image. In the pass-through copy, the main image at frame 3 differs at 20 pixels by one to three levels. These are value differences, not row shifts. Frame 3 is the first frame in which the warp carries the drawn dots forward. [Output and main-image counts](trace.json)

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison custom-dot-cells'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/custom-dot-cells.milk
```

To replay the originals, pass each name in [affected.json](affected.json) to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/ouboros-blur/corpus.json --select '^Milkdrop-Original/martin - moonlight splash\.milk$'
python3 verification/native/closeout.py verification/classic/ouboros-blur/corpus.json "$BATCH"
```
