# Component writes and main-texture sampling

The retained fixture writes a continuous horizontal colour pattern during warp. Composite samples across the texture seam at fractional texel coordinates, writes individual colour components, adds into blue and swaps red and green with an overlapping write. Native projectM 4.1.3 supplies the five reference images. Hardware Chrome on an Apple M4 Pro measured 0.104 mean RGB error out of 255 and zero pixels above the 16-level difference threshold at frame 1. [Control preset](../../fixtures/main-samplers.milk)

Five deliberate changes to the browser input were compared with the original native fixture. Replacing FC with FW, FW with FC, PW with PC, or removing the swap each produced 25.16% changed pixels at frame 1. Replacing PC with FC produced 51.41%. All five exceeded the existing 3% limit. A preliminary discontinuous stripe fixture differed on 4.04% of pixels; the continuous fixture isolates sampling from the warp shader's procedural stripe boundaries.

Of the 40 originals previously stopped at a shader assignment, 39 advanced past that diagnostic. Six of the 40 imported. Twelve next stopped at `texsize_noise_lq`. Across the collection, 35 presets now report that symbol as their first blocker and another nine report `sampler_noise_lq`.

## Collection results

All 552 input hashes were checked. All 177 accepted originals were submitted to a fresh hardware Chrome run. Native reference frames were reused from the preceding blur run for the 166 previously accepted originals. New native captures covered the 11 additional imports. All 96 earlier checkpoint matches passed again. Of the new imports, two matched, five rendered with differences, and four failed GPU preparation. Two GPU failures require vector-to-scalar assignment conversion; the other two supplied three-component texture coordinates to a two-component sampler parameter. The complete collection now has **98 checkpoint matches, 75 visual differences, 4 GPU compilation failures and 375 import errors**. The comparison exited nonzero and recorded every outcome. [Hashes, diagnostics and measurements](corpus.json)

The native harness logged OpenGL texture warnings during some new captures, including Shiny Mix. The reported comparisons use its observed output on this device. They do not establish original Winamp behavior or other hardware results.

## Full-sequence controls

*Flexi - mindblob [shiny mix]* passed every one of 120 frames. Its worst mean RGB error was 0.331 levels out of 255 and at most 0.95% of pixels exceeded 16 levels. The comparison reached 57,840 foreground pixels in the reference. This original exercises qualified wrapping and single-component writes together. [Full sequence](mindblob-sequence.json) · [Mleko at frame 90](mindblob-frame-90.png)

The Glowsticks v2 05 / Proton Lights illumination remix passed frames 1, 30, 60, 90 and 120. A fresh native capture at every frame exposed differences at frames 2, 3 and 4. At frame 2, 4.90% of pixels exceeded the 16-level threshold. The other 117 frames met all tolerances. This remains a five-checkpoint match with a known full-sequence divergence. [All 120 measurements and input hash](glowsticks-sequence.json)

The workspace gate passed all 13 tasks, including 259 unit tests and 17 hardware browser tests. A verbose shader diagnostic initially collapsed the canvas after a rejected upload. The status output now scrolls, and the lifecycle test verified that the previous preset could still advance. The full collection measurements used the same renderer before this final status-layout change.

## Reproduce

Run the workspace gate to exercise the retained fixture through the playground upload path. For independent native captures and browser comparisons of the pinned originals, use the [collection setup](../RESULTS.md#reproduce-the-collection-run-on-macos), then run:

```sh
python3 verification/native/batch.py "$work/presets" "$native" "$work/component-comparison" \
  --baseline verification/classic/blur-levels/corpus.json --full
```
