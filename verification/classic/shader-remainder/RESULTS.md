# Full original-file replay after two arithmetic fixes

On Apple M4 Pro, 501 of 541 renderable originals pass all five checkpoints against seeded projectM 4.1.3. Forty still diverge. All eleven remaining byte-originals were rechecked in native projectM and Mleko. Both reject them before the first rendered frame. The separate repair flow has its own [edited-file measurements](../import-recovery/RESULTS.md).

The 640 × 400 hardware Chrome replay completed all 2,705 comparisons with the synthetic stereo fixture. Of these, 2,606 pass. The remaining failures occur 3 times at frame 1, 11 at frame 30, 21 at frame 60, 31 at frame 90 and 33 at frame 120. Nine originals miss one checkpoint, eleven miss two, twelve miss three and eight miss four. The original-byte hashes and membership matched the pinned 552-file scan. The comparator retained the existing RGB, active-mask and hardware gates. [Per-frame measurements](corpus.json) · [Checkpoint summary](checkpoint-summary.json) · [Native rejections](native-rejections.json)

## Two renderer corrections

| Original | Verified cause | Highest mean RGB error after correction | Highest outlier rate |
| --- | --- | ---: | ---: |
| martin – butterflies | Shader remainder grouping | 0.0464 | 0.0024% |
| martin – violet flash | Shader remainder grouping and integer divisor conversion | 0 | 0% |
| Esotic & Rozzer – Now And Later | Infinite outer-border blue register | 0.00032 | 0% |
| Esotic & Rozzer – The Dark Side Of My Moon | Infinite outer-border blue register | 0.00022 | 0% |

In *butterflies*, the second bush layer alone reproduced the frame-1 error. At that draw 23.96% of pixels exceeded tolerance. The first layer had zero outliers. The linked projectM fragment shader evaluates the coordinate factor as `(1+n)%2`. At iteration one this selects zero. Mleko previously evaluated `1+(n%2)`, selecting two. In *violet flash*, projectM groups the subtraction on the right of the remainder in `n%2-.5`, then converts the divisor to an integer. The shader translator now preserves that arithmetic order and converts scalar remainder operands explicitly. Ten originals contain executable warp or composite remainder expressions. Nine render and one has an existing native-compatible equation rejection. [Isolated layer measurements](butterflies-controls.json)

The two Esotic presets compute outer-border blue from the negative logarithm of zero and use it again when calculating inner-border blue. The frame evaluator now carries the signed infinities between those assignments. On the native renderer, replacing the outer blue equation with one or two reproduced each original image byte for byte at every checkpoint. Replacing it with zero changed every checkpoint. The previous Mleko build failed all four later checkpoints in both files with 100% of pixels outside tolerance. [Native substitutions](border-controls.json) · [Pre-change browser controls](before-change-controls.json)

The authored [regression fixture](../../fixtures/remainder-and-border.milk) exercises the two remainder forms in a composite over the infinite-blue border. On the first native frame the left and right interior RGB values at (160, 200) and (480, 200) are (64, 0, 64) and (0, 0, 128). At (5, 200), the border is (64, 0, 255). The previous renderer had 63.98% outliers and the corrected renderer passes all five frames. [Before](fixture-before.json) · [After](fixture-after.json)

## Ledger reconciliation

Every rendered original received a fresh browser replay. Fifty selected originals used fresh native captures, another seventeen had missing native captures regenerated, and the remaining 474 comparisons used existing native captures with hash-checked original inputs. Separate native repeats also verified both changed historical classifications. The full replay gained 19 passing checkpoints and lost one against the previously published ledger. Four originals gained their five-checkpoint result from the code changes. *Fractopia Kaleidoscope* already passed on the pre-change renderer. *Dedicated to the sherwin maxawow* already failed frame 90 on that renderer. Both historical classifications have been corrected. [Changed checkpoints](changed-checkpoints.json)

## Remaining feedback discrepancy

In *Pastel Primer*, fresh paired runs through frame 12 tested the original, the isolated waveform, suppressed waveform, static warp, suppressed warp contribution and suppressed blur contribution against native projectM rendering each corresponding set of bytes. At frame 12 the original has 11.53% outliers. Removing the blur term from the warp brings mean RGB error to 0.00139 with zero outliers. The isolated waveform also has zero outliers. These controls localize amplification to the recursive blur contribution. They do not distinguish a differing input texture from a differing sample in the first affected draw. [Twelve-frame measurements](pastel-controls.json)

## Reproduction

Build the seeded native reference using the repository's native verification harness. From the repository root, a fresh full run using the pinned pack can be reproduced with the following commands. Use a fresh output directory with space for native and browser captures. The batch exits nonzero for ordinary visual divergences. Closeout rejects missing measurements or changed preset bytes.

```sh
python3 verification/native/batch.py "$PRESET_PACK" "$PROJECTM_REFERENCE" "$OUTPUT" \
  --baseline verification/classic/gentle-warp-translation/corpus.json --full
python3 verification/native/closeout.py verification/classic/gentle-warp-translation/corpus.json "$OUTPUT"
```

The production build, type check, lint, formatting and dead-code checks passed. All 138 retained browser tests passed. The first unit run overlapped the full GPU replay and two DJ tests exceeded their five-second timeouts. A full rerun after the GPU workloads finished passed all 499 tests.
