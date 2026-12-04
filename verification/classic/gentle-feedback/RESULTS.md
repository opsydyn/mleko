# Feedback onset in gentle happiness, frames 1–30

The first differing draw is the warp on frame 1. With black incoming history, the original warp differed by one RGB level at two of 256,000 texels. The stock waveform and border preserved those counts. The first pixel beyond the 16-level tolerance appears in the frame-11 warp. Tests used the unmodified original, seeded projectM 4.1.3, synthetic audio and hardware Chrome WebGPU at 640 × 400 on Apple M4 Pro. [Thirty-frame trace](trace.jsonl)

## First verified calculation

ProjectM computes a radius at each of the 825 warp mesh vertices. It rounds the aspect-scaled clip coordinates to float32 and uses hypotf before interpolation. Widmo had evaluated length in the GPU vertex shader. We encoded each measured fragment value’s float32 bits into four RGBA8 bytes and read back the full warp texture. The production radius differed from the reference at 117,865 pixels before the change. The corrected renderer matched every bit at all 256,000 pixels. The square of the matched radius also agreed everywhere. Blur, q30 and q32 agreed before the change. [Intermediate hashes, counts and witness values](frame-one.json)

Widmo now allocates the radius table for warp shaders that use rad, recalculates it on viewport resize and supplies the cached values through the existing storage buffer. A separate fixture amplifies the low-order bits with frac(rad × 524288). Its mean display error fell from 6.27141 to 0.00084 at frame 1 and its outlier fraction from 5.6539% to zero. The fixture passes all five native checkpoints. An initial diagnostic multiplier of 1048576 was discarded after inspecting projectM’s generated GLSL, which rendered the literal as 1.04858e+06. [Fixture](../../fixtures/warp-radius-precision.milk) · [Before](fixture-before.json) · [After](fixture-after.json)

| Frame-1 raw warp texel | Native RGB | Before | Corrected |
| --- | --- | --- | --- |
| (134, 47) | (5, 5, 5) | (6, 6, 6) | (5, 5, 5) |
| (574, 354) | (4, 4, 4) | (5, 5, 5) | (5, 5, 5) |

Coordinates here use raw warp texture rows. At the remaining texel, radius, squared radius, the blur sample and the crisp red-channel intermediate now match projectM’s float bits. The following luminance expression differs by one float32 step. This localizes the remaining frame-1 mismatch without attributing the later recursive divergence to it.

## What accumulates

Each matched-input replay starts from the original preset and advances normally to the selected frame. Immediately before that frame’s warp, both incoming history and the previous level-one blur are replaced with the native attachments. GPU readback checks every uploaded byte. The first frame has no prior blur to replace. The two engines’ decoded first-frame blur samples were zero. The trace includes incoming history, prior blur, warp, stock waveform and border, before and after the correction. An outlier has a difference greater than 16 in any RGB channel.

| Frame | Ordinary warp, differing pixels | Ordinary warp, outliers | Native inputs, differing pixels | Native inputs, outliers |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 1 | 0 | 1 (startup) | 0 |
| 2 | 1 | 0 | 0 | 0 |
| 3 | 12 | 0 | 12 | 0 |
| 11 | 910 | 1 | 10 | 0 |
| 30 | 83,209 | 7,681 | 1 | 0 |

Replacing the entire corrected frame-1 warp with the native output, then letting feedback run normally, made the frame-2 warp exact. Frame 3 again had 12 differing warp pixels, each by one level. By frame 30 this one-time intervention produced the same warp metrics as ordinary playback. Supplying both native inputs on frame 30 itself cleared all 7,681 warp outliers. The next diagnostic that can distinguish the newly introduced frame-3 errors is to hold its inputs fixed and compare the main sample, decoded blur and luminance intermediates at those 12 texels.

## Corpus qualification

All 32 selected originals were replayed on the uninstrumented renderer at frames 1, 30, 60, 90 and 120. Twenty-five passed all five. No checkpoint gained or lost a pass. The corpus remains at 497 matches, 44 visual divergences and 11 import failures out of 552. [Selection](affected.json) · [Replay transitions](cohort-outcomes.json) · [Current ledger](corpus.json)

The displayed checkpoint metrics for gentle happiness were identical before and after the radius correction.

| Frame | Mean RGB error | Outlier fraction | Result |
| ---: | ---: | ---: | --- |
| 1 | 0.00024 | 0% | Pass |
| 30 | 5.35538 | 10.0711% | Fail |
| 60 | 13.88187 | 23.7695% | Fail |
| 90 | 14.07181 | 26.3359% | Fail |
| 120 | 14.11285 | 27.0164% | Fail |

## Reproduction

Use baseline commit 3306efc for the prior renderer. Apply the readback [browser patch](browser.patch) with git apply --unidiff-zero in a disposable checkout and rebuild the playground. Copy [the trace test](trace.spec.js.in) into the browser test directory with a .spec.js extension. It addresses the measured preset’s stage order. Set COMPOSITE_ROOT to a fresh directory containing a cases.json array with one object whose file field is the absolute original preset path and levels field is [1].

Apply the [native capture patch](native.patch) with git apply --unidiff-zero to the instrumented reference used for the previous endpoint study, rebuild it, and set DISTANT_TRACE to COMPOSITE_ROOT/warp-native. It captures incoming and warpRaw on frames 1 through 30 and oldblur1 on frames 2 through 30. Use ORB_FRAME=30, WIDMO_HISTORY_SERIES=1 and WIDMO_ORB_DRAWS to capture the native post-wave and border draws. Uncompress the wave and border attachments alongside the raw textures under COMPOSITE_ROOT/warp-native. Name each capture FRAME-STAGE.rgba. Run the trace test against each renderer in a separate output directory. For the float probe, pack the IEEE-754 bits of the selected scalar from least to most significant byte into RGBA, and compare the raw warp textures using the same row order.

For ordinary qualification use an uninstrumented build, set PACK to the pinned preset directory, REF to the seeded projectM executable and OUT to a new directory, then run the following from the repository root.

```sh
BASE=verification/classic/spiro-endpoints/corpus.json
SELECT=$(python3 -c 'import json,re;print("^(?:"+"|".join(map(re.escape,json.load(open("verification/classic/gentle-feedback/affected.json"))))+")$")')
python3 verification/native/batch.py "$PACK" "$REF" "$OUT" --baseline "$BASE" --select "$SELECT"
python3 verification/native/closeout.py "$BASE" "$OUT"
```
