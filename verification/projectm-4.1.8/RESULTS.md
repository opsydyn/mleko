# Shader audio and feedback decay against projectM 4.1.8

11 December 2026. [ADR-0012](../../docs/adr/0012-milkdrop-fidelity.md) · [Individual frames, masks, hashes and build identity](measurements.json) · [Three additional originals](three.json) · [Affected originals](impact.json)

## Paired results

The baseline is the player at `1d18c60`. The second build uses Authentic. Each column compares the browser to the same native 4.1.8 frames. Error is mean absolute RGB difference in levels out of 255, averaged across the frames. Lower is better.

| Focused probe | Frames passing before | Frames passing after | Error before | Error after | Worst after |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Six shader bands](../fixtures/shader-bands.milk) | 19/120 | 120/120 | 106.01807 | 0.02293 | 0.24125 |
| [Fixed warp decay](../fixtures/feedback-decay.milk) | 2/120 | 120/120 | 94.23333 | 0 | 0 |

The band probe displays RGB for bass, mid and treble. The upper and lower halves show instantaneous and attenuated values. The left half samples the warp result and the right half calculates the same function in the composite. Each value maps through `v/(1+v)` to show large transients without clipping. At frame 30 the top readout changed from (3, 3, 5) to (143, 142, 171) on both sides, matching 4.1.8. All 120 frames passed, with 15 exact RGB matches. The maximum fraction of pixels over the 16-level threshold was 0.25%.

The decay probe seeds a white frame, then recirculates it without further input. At authored decay 0.98 the old frame 30 read 39 and frame 60 read 8. Authentic read 143 and 77. From frame 61 the equation requests 1.1. The old picture rose to 255 by frame 120. The corrected gain held the picture at 77. All 120 corrected frames matched native RGB exactly. These are framebuffer values including 8-bit rounding.

## Preset comparisons

Five frames per preset, at 1, 30, 60, 90 and 120. The last column gives the count passing against 4.1.8 in each build.

| Preset | Error before | Error after | Passing before → after |
| --- | ---: | ---: | ---: |
| First Light | 10.45639 | 11.85603 | 1 → 1 |
| Mleko | 29.61102 | 24.32959 | 0 → 0 |
| Afterglow | 13.14460 | 12.66338 | 1 → 1 |
| Split name (the Dome ps3) | 18.53485 | 18.83063 | 1 → 1 |
| Dragon Science | 40.92440 | 26.90658 | 0 → 0 |
| Postcard from Fractopia | 2.28801 | 2.28801 | 3 → 3 |
| What to do [Phat edit] | 2.43290 | 2.27779 | 4 → 4 |
| **All seven** | **16.77031** | **14.16457** | **10/35 → 10/35** |

Four errors fell, two rose and one was equal. Every preset still missed at least one checkpoint. Mleko's frame 60 mean channel level rose from 31.28 to 65.66 versus 65.61 native. Its trails occupy different positions, as the images show. That frame still has 68.25% of pixels over the 16-level threshold. First Light and Mleko already differ on frame 1, before trails can accumulate. The next comparison should isolate waveform placement and warp coordinates before changing any further rules.

| Frame 60 | Before | Authentic | Native 4.1.8 |
| --- | --- | --- | --- |
| Mleko | ![Old Mleko](mleko-before-60.png) | ![Authentic Mleko](mleko-after-60.png) | ![Native Mleko](mleko-projectM418-60.png) |
| Afterglow | ![Old Afterglow](afterglow-before-60.png) | ![Authentic Afterglow](afterglow-after-60.png) | ![Native Afterglow](afterglow-projectM418-60.png) |

### Isolating the two changes

An additional temporary control started with the instrumented 4.1.3 sources. In `MilkdropShader.cpp` we removed division by 100 for exactly the six supported bands. In `PerPixelMesh.cpp` we replaced the historical decay block with `std::min(static_cast<float>(*perFrameContext.decay), 1.0f)`. The control used the same compiler settings, clock, textures, samples and capture client. It is recorded only as `diagnostic`.

Against this control, both probes were exact at all five checkpoints. First Light, Afterglow and the split-name original passed all five, with mean errors 0.00252, 0.00008 and 0.00006 respectively. Mleko passed one checkpoint and averaged 1.18115. Its older build also missed three checkpoints against stock 4.1.3. This isolates a pre-existing discrepancy on the house preset and leaves the larger differences between reference releases for further investigation.

## Preservation and coverage

- The original 4.1.3 [552-preset ledger](../classic/phat-held-sum/corpus.json) has SHA-256 `35e050f4014bc234c16f5d73f2047657e88bf6c9e4b6334ed6a7fd8099fcfe9f`. All 21 entries in [SHA256SUMS](../SHA256SUMS) passed.
- The historical browser profile reproduced all 240 original probe PNGs byte for byte. It also reproduced the 30 original PNGs from the two probes and first four presets at five checkpoints each. A second Authentic capture reproduced those 30 revised PNGs.
- The 4.1.3 batch remeasured Dragon Science, Postcard and Phat edit. All 15 checkpoints passed with the same RGB errors as the historical ledger. Dragon Science's active pixel counts differ from its saved run. Closing that batch in scratch storage gave 552 matches, including 549 carried forward. The corresponding partial 4.1.8 batch was rejected for cross-version carry-forward. A mixed-version report and an unversioned executable were also rejected.
- All 552 file hashes and import kinds matched the originals ledger. A separate CPU replay compared the baseline, historical profile and Authentic for 120 ticks each. Serialized stage descriptions matched after normalising only checkout roots in asset URLs. Asset bytes matched. Every historical uniform and storage buffer matched the old build byte for byte across 66,240 steps. These are inputs to WebGPU. The full collection's pixels were last qualified in the historical ledger.
- Authentic changed shader storage for 32 originals. The decay uniform changed for 208, including 147 using the fixed warp and 61 with an authored warp that bypasses that multiplier. The two active groups are disjoint. The [179 names](impact.json) identify potentially affected inputs, including changes that a preset may mask.

## Method and reproduction

Apple M4 Pro, Chrome 159.0.8154.58 with hardware WebGPU and native macOS OpenGL. 640 × 400 at DPR 1, 60 logical frames/s, the same synthetic 48 kHz stereo fixture. The common [capture harness](../native/reference.mm) and [instrumentation](../native/instrument.py) produced identical 120-frame trace hashes on the six paired inputs. The browser analysed PCM independently. Playback latency, frame pacing and performance with real music are separate measurements.

The [comparator](../../apps/playground/browser/pixels.ts) uses mean RGB error ≤3, at most 3% of pixels with any channel differing by more than 16 and foreground precision and recall ≥0.90 where defined. Foreground is any channel above 48 within the 16-pixel interior, matched within two pixels. Null metrics indicate an empty mask. The split-name input used the existing joined-line native copy. OpenGL reported a unit-zero missing texture on this input in both versions. The 4.1.3 client also logged GL 500 before readback. Pixel readback succeeded.

In [measurements.json](measurements.json), `before` and `after` use stock 4.1.8 rendering. `historical` compares the replay profile with stock 4.1.3. `meanRGB` lists old browser, revised browser and 4.1.8 channel averages in that order. Frame hashes cover the PNGs, except for the diagnostic PPMs. The `sequences` section contains the two every-frame comparisons. [three.json](three.json) adds the three original files and their historical replay metrics.

Use the [project toolchain](../../README.md), Xcode Command Line Tools, CMake and Python 3. Run from the checkout root. The native build commands print their own executable paths. The optional `PROJECTM_418_ARCHIVE` points at a cached release tarball subject to the same SHA-256 check.

```sh
work=$(mktemp -d)
bash verification/native/build.sh "$work/first-light" > "$work/build413.log"
bash verification/native/build-4.1.8.sh > "$work/build418.log"
ref413=$(sed -n 's/^Reference executable: //p' "$work/build413.log")
ref418=$(sed -n 's/^Reference executable: //p' "$work/build418.log")
bun run build

capture() {
  MLEKO_TEXTURE_DIR="$PWD/packages/mleko/assets" MLEKO_CAPTURE_ONLY=1 \
    bun verification/native/corpus.ts "$@" > "$work/capture.log" || return 1
  manifest=$(sed -n 's/^Native comparison manifest //p' "$work/capture.log")
  MLEKO_RGB_MASK=1 MLEKO_MILK_CORPUS="$manifest" \
    bunx playwright test -c apps/playground/playwright.config.ts programmable.spec.ts \
    -g 'native comparison' --output "$(mktemp -d "$work/run.XXXXXX")"
}
MLEKO_ALL_FRAMES=1 capture "$ref418" verification/fixtures/shader-bands.milk verification/fixtures/feedback-decay.milk
MLEKO_ALL_FRAMES=1 capture "$ref413" verification/fixtures/shader-bands.milk verification/fixtures/feedback-decay.milk
capture "$ref418" verification/fixtures/first-light.milk apps/playground/src/brand/mleko.milk apps/playground/src/brand/afterglow.milk verification/fixtures/split-name.milk
```

The last command returns a failing status for the four open comparisons. For the original build, build a separate checkout of `1d18c60` with frozen dependencies. In that checkout run the same filtered Playwright command with the absolute 4.1.8 manifest path and the same value of `MLEKO_ALL_FRAMES`. That harness always uses the old rendering rules. The new harness selects the replay profile for 4.1.3. Use [the pinned collection checkout](../classic/RESULTS.md#reproduce-the-collection-run-on-macos) as `PACK` for the additional comparisons.

```sh
selection='Dragon Science|what to do .Phat edit|postcard from Fractopia'
python3 verification/native/batch.py "$PACK" "$ref413" "$work/historical" --select "$selection"
python3 verification/native/batch.py "$PACK" "$ref418" "$work/current" --select "$selection"
```

The second batch records three divergences. For the CPU replay, call `programmableMilk` from both checkouts with the same original text. In the new checkout compare its default against a second instance with argument four set to `projectm-4.1.3`. Use each input’s declared sizes for fresh float32 arrays per preset, reuse them across calls to `fill(tick, 640, 400, uniforms, storage)` for ticks 0–119 and compare the bytes on every tick. A changed uniform counts as active decay only when the generated warp reads `params.w` to multiply its history sample.

Local checks passed for build, type checking, lint, formatting and dead code. Vitest passed 1,309 tests and skipped nine. Chrome passed all 177 tests in `first-light`, `programmable`, `fidelity`, `files`, `dj-program` and `rack-program`, including the normal Player without probe mode.
