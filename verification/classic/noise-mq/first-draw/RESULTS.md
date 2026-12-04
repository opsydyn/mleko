# Where the first visible ORB warp gets its error

All three first visible native warps reproduced within one mean channel level of projectM in ordinary WebGPU playback. The pixel differences already existed in the input. Replacing that input with projectM’s post-motion RGBA8 texture eliminated every RGB outlier at the warp, even with Widmo generating its own mesh coordinates.

| Original | First visible native draw | Outliers immediately after that draw | First visible warp frame | Ordinary warp outliers | Native-history warp outliers |
| --- | --- | ---: | ---: | ---: | ---: |
| Inferno | Motion vectors, frame 79 | 128 | 79 | 261 | 0 |
| Pastel Primer | Custom waveform 0, frame 2 | 6,548 | 3 | 4,022 | 0 |
| Quicksand | Motion vectors, frame 79 | 118 | 79 | 183 | 0 |

Each outlier is a pixel with an absolute RGB channel difference greater than 16 on a 0–255 scale. Measurements use 640 × 400, projectM 4.1.3, the Apple M4 Pro and the standard synthetic audio. Both motion draws started with identical RGBA attachments. Each introduced 128 unequal alpha pixels. Pastel Primer’s incoming history and frame-2 warp matched exactly before waveform 0 introduced its RGB differences.

## Controls

The native probe counted nonblack pixels after each named draw on each of 120 frames. For each first visible warp, the browser probe measured ordinary playback, then injected the native post-motion texture, then also supplied projectM’s 825 vertex UVs. The injected texture was read back and compared byte for byte. Each intervention started from a fresh session. Three additional preset copies fixed only the MQ sampler coordinate to (0.125, 0.875) throughout playback. Each copy was compared with its own native history. All six native-history comparisons had zero outliers, with and without vertex substitution. [Measurements by original and intervention](observations.json)

Native instrumented display captures reproduced the prior five checkpoints byte for byte in all three originals. The existing native GL 0x500 setup/readback and unloadable-texture messages were present during these runs. The study isolates the first visible warp. A [frame-79 follow-up](../motion-79/RESULTS.md) isolates coverage in the two motion draws. Later visible checkpoint divergence and waveform geometry versus blending remain open. The corpus retains 393 matches, 92 divergences and 67 import failures.

## Reproduction

Use a disposable checkout containing this study and its seeded native comparison build. The measured renderer revision was `2db690b`. After the usual native instrumentation and before compiling, apply the one-checkpoint draw patch, the warp-inputs native patch and this directory’s onset patch in that order. Use the same compile and link options as verification/native/build.sh.

```sh
study=verification/classic/noise-mq/first-draw
patch -d "$projectm_source" -p1 <verification/classic/one-checkpoint/native.patch
patch -d "$projectm_source" -p1 <verification/classic/warp-inputs/native.patch
patch -d "$projectm_source" -p1 <"$study/onset.patch"
# Build and link the patched native reference, then capture in a fresh directory.
python3 "$study/capture.py" "$reference" "$pack" "$work"
patch -p1 <verification/classic/draw-census/browser.patch
patch -p1 <verification/classic/warp-inputs/native-uv.patch
cp "$study/trace.spec.js.in" apps/playground/browser/mq-trace.spec.js
bun run build
WARP_STUDY="$work" bunx playwright test -c apps/playground/playwright.config.ts mq-trace.spec.js
```

The 21 hardware checks validate input identity, hardware use and complete readbacks. Each writes its measured errors to a JSON file named for the preset hash and intervention.
