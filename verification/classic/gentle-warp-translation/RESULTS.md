# Warp translation in gentle happiness

At 640 × 400 on Apple M4 Pro, the first ordinary feedback difference occurred in the frame-11 warp. Incoming history and blur matched projectM. Ten grayscale texels changed, nine by one level and one by two. The waveform and border carried the same error forward. Across frames 1–10 every traced feedback attachment matched in RGB. [Thirty-frame before and after trace](ordinary.json)

With identical history and blur, the frame-11 horizontal sampling coordinate differed at 181,361 of 256,000 fragments, including all ten witnesses. Four witnesses had a differing main sample and six had a differing decoded blur. All ten vertical coordinates matched. The per-vertex transform inputs agreed. Substituting isolated native vertex output failed to clear the horizontal error in the linked draw.

The programmable warp now scales translation by inverse aspect and combines it with the texture bias in one fused multiply-add. The final fused multiply-add scales the rotated, recentered coordinate and adds that bias. Moving the rounding point made every horizontal coordinate and the entire RGBA8 warp match. The 315 vertical coordinate differences remained and had no effect on this draw's output bytes. [Full-frame hashes and ten witness values](frame-11.json)

During uninterrupted replay all traced feedback attachments match in RGB through frame 14. Frame 15 starts with matching history and blur and produces one warp texel differing by one level. Frame 30 has 40 differing warp texels, each within five levels.

## Ordinary playback

| Frame | Previous RGB outliers | Current RGB outliers | Current mean RGB error | Result |
| ---: | ---: | ---: | ---: | --- |
| 1 | 0% | 0% | 0.00024 | Pass |
| 30 | 9.9344% | 0% | 0.0006 | Pass |
| 60 | 23.1344% | 1.1609% | 1.0702 | Pass |
| 90 | 25.3332% | 19.7266% | 9.3416 | Diverged |
| 120 | 27.2523% | 26.1437% | 13.0507 | Diverged |

Six pinned originals were freshly replayed at all five checkpoints. Four passed all five. The distant point between still diverged at frame 120. Gentle happiness gained two passing checkpoints. Other ledger entries retain their previous measurements. [Cohort outcomes](cohort-outcomes.json) · [Full ledger](corpus.json)

The retained [translation fixture](../../fixtures/warp-translation.milk) amplifies the low bits of the horizontal sampling coordinate. The old shader failed the browser regression. The corrected shader passed all five native comparisons. Run the playground GPU suite, or select the Playwright test named “retained classic comparison warp-translation” against a fresh production build. [Baseline metrics](fixture-before.json) · [Corrected metrics](fixture-after.json)

To repeat the six-original comparison, supply the pinned preset pack, native projectM reference executable and a fresh output directory. The baseline is the ledger immediately before this change. The batch reports a failing exit status when an original diverges. Closeout checks that all five measurements exist and that the preset bytes match the baseline.

```sh
python3 verification/native/batch.py "$PRESET_PACK" "$PROJECTM_REFERENCE" "$OUTPUT" \
  --baseline verification/classic/gentle-product/corpus.json \
  --select 'gentle happiness|tiling the tube|organic light|the distant point between|dots \(layered\)'
python3 verification/native/closeout.py verification/classic/gentle-product/corpus.json "$OUTPUT"
```
