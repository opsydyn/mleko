# Filtering feedback on textured shape draws

For each of the three originals that missed frame 30 alone, we compared 30 consecutive frames of ordinary playback against native projectM 4.1.3. A second run replaced incoming RGBA history with the native attachment before motion on every frame. Readback confirmed identical incoming pixels, including alpha, on all 90 controlled frames. Both runs used hardware Chrome, an Apple M4 Pro, 640 × 400 and the same synthetic stereo input. We repeated both series with the corrected sampler. [Baseline measurements](before.jsonl.gz) · [Corrected measurements](after.jsonl.gz)

| Original | First draw with any RGB pixel over 16 on equal history | First ordinary displayed frame outside tolerance | Where the error grew |
| --- | --- | ---: | --- |
| Tumbler Demon | Frame 1, custom wave 0, 10 pixels | 24 | Frame 2 started the textured triangle with an exact warp attachment and ended it with 2,627 outliers. At frame 7 that draw had 7,778 outliers. The correction reduced them to zero. |
| Fractal Grinder | Frame 1, custom wave 3, 5 pixels | 3 | The four textured shapes added 2,662 outliers on frame 2 after an exact warp. At frame 6 the last shape had 7,700. The correction reduced them to zero. |
| Snapshot Of Space | Frame 2, built-in waveform, 78 pixels | 13 | Motion and warp already differed by up to 5 and 3 levels on frame 2. The waveform raised the maximum to 151. Giving both renderers the same incoming history on every frame kept all 30 displayed comparisons within tolerance. |

At each textured draw, the native probe queried the actual texture, sampler object, minification, magnification and both address modes on texture unit zero. All 120 triangle draws in *Tumbler Demon* and 480 shape draws in *Fractal Grinder* used nearest for both filters and repeat on both axes. *Snapshot* drew no textured shapes. The first candidate used the host’s nearest-repeat sampler for every textured shape. In the wider replay it lost frames 30, 60 and 90 on both *Blame Hoffman* and *The Wild Vort*. Native measurements showed a linear-clamp sampler object bound on all 120 shape draws in each. The blur pass leaves this sampler bound on unit zero. The first textured shape instance consumes it and then unbinds it. Subsequent textured instances use the texture’s own nearest-repeat filter. The final renderer sets the selection per instance in draw order, including animated texture enablement. [Per-binding observation counts](gl-state.json)

Frame 30, *Fractal Grinder*: [prior Mleko](grinder-prior.png) · [corrected Mleko](grinder-corrected.png) · [native projectM](grinder-projectm.png).

## Independent fixtures

A red square occupies part of the first frame. On the second frame a larger polygon samples its edge at fractional positions. Across the full 640 × 400 image the previous filter differed from projectM at 471 pixels. The nearest-repeat version reproduced every native RGB byte. The browser regression checks five red-channel values on row 210.

| x | 233 | 234 | 235 | 287 | 288 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Prior Mleko | 4 | 50 | 234 | 180 | 20 |
| projectM and corrected Mleko | 0 | 58 | 255 | 255 | 0 |

A second fixture requests blur and draws two textured instances with the same sampled image. On each of the 120 frames, native GL reported linear-clamp for the first instance and nearest-repeat for the second. At frame 30, nearest-only and linear-only filtering each produced 274 outliers. The final renderer reproduced every RGB byte. At x coordinates 102, 136, 422 and 456 on row 200 the native red values were 227, 223, 255 and 255. This distinguishes both instances from the opposite binding.

[Single-shape fixture](../../fixtures/nearest-shape.milk) · [Two-instance blur fixture](../../fixtures/blur-shape-samplers.milk) · [Hardware regression](../../../apps/playground/browser/programmable.spec.ts)

## Production qualification

All 161 imported originals that emit a textured-shape shader and the *Snapshot* control ran from reset at the five standard checkpoints. All 810 comparisons completed. Among the 162 originals, 135 passed every checkpoint and 27 still differed. The correction gained 77 passing checkpoints with zero losses. Twenty-two originals became five-checkpoint matches. Across the pinned collection of 552, the combined ledger records **419 matches, 66 rendered divergences and 67 import failures**. The remaining 323 graph imports retain their prior measurements. [Per-original promotions](cohort-outcomes.json) · [Checkpoint totals](checkpoint-summary.json) · [Combined ledger](corpus.json)

The retained diagnostic probe on the final shader reproduced all 30 ordinary and equal-history frame measurements for each of the three subjects. For the two recovered originals, ordinary playback passed tolerance on every frame from 1 through 30. *Snapshot* first exceeded the displayed outlier limit at frame 13 and retained a frame-30 mean RGB error of 3.958. Its motion-vector and built-in waveform draws can now be isolated on frame 2 before feedback accumulates.

The final production build passed all 425 unit tests and 91 ordinary hardware-browser tests, type checking, linting, formatting and dead-code analysis. During an earlier candidate run, one preview navigation failed while another command rebuilt the preview. Rerunning on a stable build cleared it. Both retained diagnostic browser probes use the repository’s template suffix so dead-code analysis checks the runnable source tree.

## Reproduction

Use the seeded projectM reference, original pack and input fixture from the [collection instructions](../RESULTS.md#reproduce-the-collection-run-on-macos). The prior renderer is 07b03fc. For the native series, apply the [attachment probe](../one-checkpoint/native.patch) and [all-draw series patch](native-series.patch) after the normal reference instrumentation. For the sampler query apply [native-sampler.patch](native-sampler.patch) and set SHAPE_SAMPLERS=1 on the native run. It prints side count, texture ID, sampler ID, min/mag filter and S/T address modes.

For browser readbacks, use a disposable Mleko checkout. Apply the [all-draw readback patch](browser.patch). Copy [the probe template](draws.spec.js.in) to apps/playground/browser/draws.spec.js. Follow the [series runner setup](../feedback-growth/RESULTS.md#reproduction) with [subjects.json](subjects.json) as MLEKO_CONTROLS, an ordinary native batch manifest as MLEKO_TRACE_JOBS, and the corresponding prior or corrected ledger as MLEKO_EXPECTED_CORPUS. Run the installed probe after building. Native PNGs and PPMs must both be present. The reference logs its existing initialization/readback GL 0x0500 diagnostic and, for some corpus files, unloadable texture-unit messages.

Each compressed JSON Lines record contains 30 stage comparisons and 30 display scores per playback mode. Stage arrays give summed absolute RGB error, pixels exceeding 16 in any channel, peak channel error, unequal alpha count and unequal RGB pixel count. The production compatibility gate uses ordinary playback at frames 1, 30, 60, 90 and 120.


For the production comparison select the union of [affected.json](affected.json) and the three [subjects](subjects.json), then run the ordinary batch and closeout against the previous corpus.

```sh
study=verification/classic/shape-sampler
prior=verification/classic/wave-sample-position/corpus.json
selector=$(python3 -c 'import json,re,sys; from pathlib import Path; d=Path(sys.argv[1]); names=set(json.loads((d/"affected.json").read_text())); names.update("Milkdrop-Original/"+r["name"]+".milk" for r in json.loads((d/"subjects.json").read_text())); print("^(?:"+"|".join(map(re.escape,sorted(names)))+")$")' "$study")
python3 verification/native/batch.py "$pack" "$reference" "$output" --baseline "$prior" --select "$selector"
python3 verification/native/closeout.py "$prior" "$output"
```
