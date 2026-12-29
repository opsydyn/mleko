# Pressure Live verification

Linux x86-64 cloud guest, Rust 1.101.0 release builds, Node 24.22.3, npm 11.19.1 and Chromium 156.0.8078.79. The [player guide](../../player/README.md) lists reproduction commands. All audio here is synthesized from AP-001 on the local machine.

## Reference comparison

After building, `node verify.mjs` renders 3,894,085 mono frames per path through the Wasm module in blocks of up to 128 frames. Each float is compared with the corresponding signed 24-bit sample in the previously [matched files](phase-1-filter.md). These are uninterrupted passes from bar one with no manual overrides. One 24-bit quantization step is 1/8,388,608 on this scale.

| Path | Maximum absolute difference in 24-bit steps | Peak amplitude |
| --- | ---: | ---: |
| Saw A | 1.50 | 0.472414 |
| Saw B | 1.625 | 0.674315 |
| Square A | 1.50 | 0.439676 |
| Square B | 1.50 | 0.524685 |

The player keeps floating-point samples through the gain trim. The WAV path quantizes the raw render and the matched output. The agreement validates the live port against the prior synth versions. It provides no independent measurement of TB-303 hardware.

## Behavior

The five Wasm tests cover score boundaries, control ranges, signal changes on all four paths, hand-back to moving automation, independent A/B and oscillator crossfades, play, pause, both repeat modes and stable Wasm memory. The bar 29–30 loop reproduced the same floating-point samples on the next pass. The native allocator test includes control changes, cueing and a loop wrap with zero allocations or frees after setup.

## Timing

`node timing.mjs` ran the 128-frame mix and typed-array copy continuously for a full take. It changed cutoff every 16 blocks and toggled filter or oscillator choices during playback. The table includes isolated scheduling delays. The nominal 128-frame interval is 2.667 ms at 48 kHz.

| Implementation | Calls | Median ms | p99 ms | Worst ms | Over interval | Total s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Separate source per path | 30,423 | 0.271 | 0.647 | 6.847 | 13 | 9.063 |
| Shared source | 30,423 | 0.256 | 0.673 | 4.935 | 14 | 8.740 |

These are unpaced wall times in Node including pre-emption. There is no audio device or playback buffer in this test. The shared version does less duplicate work and took less time in total. The tail still extends past a block interval.

## Chromium playback

The Playwright test uses a muted headless browser on a virtual secure origin. The managed browser here blocks direct file navigation. The file was loaded from memory with every other request rejected. A tap on the worklet output verified that playback produced nonzero samples, then silence on pause and stop. Dragging the five knobs produced values within 0.000001 of the matching Wasm panel readouts. The test exercised controls before startup and during playback, the two-bar wrap, waveform seeking, keyboard shortcuts, both oscillators, both filters and page widths down to 320 px.

The full pass played all 48 bars with changes on bars 5, 9, 17, 23, 29, 33, 37 and 41. Count changes in the browser's AudioContext playbackStats from just before Play to the final frame. The base latency in frames is rounded from the reported seconds times 48,000. It is separate from the 128-frame worklet quantum.

| Path | Base latency in frames | Underruns | Underrun duration |
| --- | ---: | ---: | ---: |
| Initial build, interactive latency hint | 481 | 8 | 80.2 ms |
| Constant source through a copy-only worklet, interactive | 481 | 5 | 50.1 ms |
| Shared source, 512/48000 second latency hint | 512 | 2 | 21.4 ms |

The control run used a separate muted Chromium instance with the same flags. A mono ConstantSourceNode at 0.015 fed an AudioWorklet that only copied its input to its output. An AnalyserNode confirmed the signal. We sampled the same counters 81.13 seconds apart. A minimal graph also glitched on this host, so the synthesizer alone cannot explain the result.

The final build reached frame 3,894,085 with a reported average playback latency of 32 ms. It still missed two deadlines. Only one full pass per configuration was measured, and both the code and latency hint changed. The difference cannot be attributed to either change alone. These virtual output tests do not establish physical latency, Core Audio reliability or a fix for the [native JACK xruns](phase-1-filter.md).
