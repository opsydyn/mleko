# Slowfast and line row ties

Over 120 consecutive frames, *fed - slowfast 1.1* now matches projectM 4.1.3 on the Apple M4 Pro byte for byte at every frame, instead of at frames 1 to 49. At frame 50 its classic waveform line passed the centre of a pixel column exactly on the boundary between two rows, and projectM lit the other row. projectM draws the waveform into a framebuffer whose rows run from the bottom, so the rasterizer's tie rule picks the opposite row there. Mleko now draws these lines in a frame flipped the same way. Replaying the 242 importable originals that draw such a line gained two checkpoints and lost none: *Geiss - Liquid Beats (janky ripple warp reflecto)* now passes frames 30 and 60 and fails only at frame 90. Byte-identical checkpoints rose from 508 to 525 and mean RGB error over the corpus fell from 0.22781 to 0.20146. The ledger still records **523 matches, 18 visual divergences and 11 original-byte import failures**. [Complete ledger](corpus.json) · [Checkpoint summary](checkpoint-summary.json)

## Where the frame diverged

After the [float-value correction](../slowfast-float-values/RESULTS.md), frame 50 of *slowfast* differed from projectM at 6 pixels in columns 303 and 304 of rows 143 to 145, where the classic waveform line crosses. The feedback carried the difference on, to 25,341 pixels by frame 120. [Frame-50 trace](trace.json)

A copy that draws only the waveform line on a black image differed at 2 pixels of that frame: Mleko lit (304, 145) and projectM lit (304, 144). A copy of the pinned projectM build wrote each vertex as hexadecimal floats. The segment there runs from (304.35813, 145.02929) to (305.09059, 144.87303) in window coordinates, and passes the centre of column 304 at y 145.000.

Over 120 frames the line-only copy differed at 15 frames and 48 pixels. Every one is half of a pair in one column, on either side of a row boundary, where the nearest segment passes the column's centre within 0.47 of a 1/256-pixel step of that boundary. Mleko lit one row and projectM the other.

| Frames | Row boundary, from the top | Mleko lit | projectM lit |
| --- | ---: | --- | --- |
| 50 | 145 | Row below | Row above |
| 60 | 269 | Row below | Row above |
| 77 | 328 | Row below | Row above |
| 117 | 112 | Row below | Row above |
| 80, 100, 108, 111, 116, 119 | 100 | Row above | Row below |
| 84, 87, 92, 95, 103, 111 | 300 | Row above | Row below |

*Rows 100 and 300 are the top and bottom of the waveform's circle, where the line runs level. Frame 111 has a pair at each.*

Neither renderer always takes the upper row or the lower one, so no fixed tie direction in Mleko's frame reproduces projectM. In every case projectM's choice is the mirror image of Mleko's.

## projectM's frame

projectM renders the waveform into an OpenGL framebuffer, whose row 0 is at the bottom, and the image is turned over when it is shown. Mleko's WebGPU target has row 0 at the top. The two place a line at the same pixels except where a sample falls exactly on a row boundary: the rasterizer's tie rule is fixed in framebuffer coordinates, so in the mirrored frame it lights the mirrored row.

Mleko already drew thick custom-wave lines in a flipped intermediate image for the same reason.

## Production change

A classic waveform that draws a smoothed line strip, thin or thick, is now drawn as thick custom-wave lines are: the image is copied into an intermediate target with its rows reversed, the line is drawn there with its y negated, and the result is copied back with its rows reversed again. This covers waveform modes 0, 1, 5, 6 and 8. Dots keep their measured cells, and the centred spiral, the row-aligned line and the derivative line keep their own row rules. [Wave geometry](../../../packages/mleko/src/legacy-gpu.ts) · [Flip passes](../../../packages/mleko/src/legacy-geometry.ts)

A unit test requires the flipped target, the load of the intermediate image and the negated y for thin and thick smoothed lines, and requires that dots and the three other line kinds draw straight into the feedback image. Another pins the order of the stages around the line. Each of seven targeted mutations fails them: lines not flipped, dots or every classic line flipped too, y not negated, the intermediate image not loaded, the line drawn straight into the feedback image and the flip passes dropped.

## Regression fixture

The [fixture](../../fixtures/classic-line-row-ties.milk) draws the classic circle waveform as a thin line over a feedback image that fades by 0.02 a frame. Before the change, 71 of its 120 frames differed from projectM, from frame 50 on, at 334 pixels in all: 3, 7 and 6 pixels at frames 60, 90 and 120. That is far inside the usual tolerances, so the comparison requires every RGB byte to equal projectM's. With the change, all 120 frames match exactly. [Fixture measurements](fixture-metrics.json)

![Line pixels differing from projectM: before and after the change](line-differences.png)

*Crops of 12 by 8 pixels from the line-only copy at frames 50, 80, 84 and 111. Grey marks a lit pixel that matches projectM; orange marks a pixel that differs. Top: before the change. Bottom: after it.*

## Corpus replay

A fresh scan confirmed the SHA-256 values of all 552 originals. The change affects the 244 originals whose classic waveform is a smoothed line strip: 141 in mode 0, 35 in mode 1, 23 in mode 5, 44 in mode 6 and one in mode 8, of which 108 draw it thick. The 242 that import were replayed at frames 1, 30, 60, 90 and 120 against fresh projectM references. Measurements changed for 68 of them, 33 with thick lines. No outcome changed. [Replayed originals](affected.json)

| Measure | Before | After |
| --- | ---: | ---: |
| Originals matching at all five checkpoints | 523 | 523 |
| Passing checkpoints gained or lost | — | +2, −0 |
| Byte-identical checkpoints of the 242 replayed originals | 234 | 251 |
| Byte-identical checkpoints of all 541 importable originals | 508 | 525 |
| Mean RGB error over all 2,705 checkpoints | 0.22781 | 0.20146 |

Both gained checkpoints are in *Geiss - Liquid Beats (janky ripple warp reflecto)*, which still diverges. Its error fell from 2.85 to 0.000003 at frame 30, from 35.18 to 0.009 at frame 60 and from 58.32 to 27.48 at frame 90, the one checkpoint it still fails. Those three falls account for nearly all of the fall in the corpus mean. *fed - slowfast 1.1* became byte-identical at frames 60, 90 and 120, and so at all five checkpoints. Seventeen checkpoints became byte-identical in all, including three each of *ORB - Quicksand Lab* and *Flexi, Rovastar + Geiss - Fractopia vs bas relief*. None lost byte identity. *Stahlregen + martin + others - Psychedelic Metal Flower* fell from 0.64 to 0.006 at frame 60.

Of the 1,210 replayed checkpoints, mean RGB error fell at 179 and was unchanged at 1,028. It rose at three. One is frame 120 of *martin - lightning [Goody tunnel artifact tweak]*, which already diverged there: from 21.08 to 21.16. The other two are in originals that still match, by 0.0005 at most.

## Next difference

*fed - slowfast 1.1* now matches projectM byte for byte at all 120 consecutive frames, and so do the line-only copy and the fixture. This trace of it is complete. Eighteen originals still diverge. Four fail at a single checkpoint; of those, *Geiss - Liquid Beats (janky ripple warp reflecto)* is now within 0.01 of projectM through frame 60 and fails at frame 90. The [wave-alpha correction](../liquid-beats-wave-alpha/RESULTS.md) traces it.

The centred spiral, the row-aligned line, the derivative line and thin custom-wave lines still draw straight into the feedback image. Whether projectM's flipped frame moves their ties too has not been measured.

## Reproduce the comparison

Run these commands from the repository root. The automated regression requires Chrome with hardware WebGPU and uses the retained native images.

```sh
bun run build
bunx playwright test -c apps/playground/playwright.config.ts -g 'retained classic comparison classic-line-row-ties'
```

To regenerate the native fixture frames on macOS, build the pinned reference with `bash verification/native/build.sh` and set `REFERENCE` to the executable it prints.

```sh
MLEKO_CAPTURE_ONLY=1 MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" \
  bun verification/native/corpus.ts "$REFERENCE" verification/fixtures/classic-line-row-ties.milk
```

To replay the originals, pass each name in [affected.json](affected.json) that does not record an import error to the batch comparator as an anchored `--select` pattern. Then close out the batch against the previous ledger.

```sh
python3 -c 'import json, re, sys; sys.stdout.write("".join("--select\0^" + re.escape(r["name"]) + "$\0" for r in json.load(open(sys.argv[1])) if r["was"] != "import-error"))' \
  verification/classic/slowfast-line-ties/affected.json |
  xargs -0 python3 verification/native/batch.py "$PACK" "$REFERENCE" "$BATCH" --baseline verification/classic/slowfast-float-values/corpus.json
python3 verification/native/closeout.py verification/classic/slowfast-float-values/corpus.json "$BATCH"
```
