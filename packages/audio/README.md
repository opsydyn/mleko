# @widmo/audio

Stereo playback, mixing and analysis for Mleko. Run commands from the [workspace root](../../README.md).

## Tutorial

Generate one frame of test audio and inspect its spectrum without starting a browser.

```sh
bun -e 'import { fillFixture, createAnalysis } from "./packages/audio/src/index.ts";
const pcm = new Float32Array(1600);
fillFixture(0, pcm);
const frame = createAnalysis().update(pcm, 0);
console.log(frame.spectrumLeft.length, frame.spectrumRight.length)'
```

Both numbers should be `512`. Try `fillFixture(119, pcm)` and inspect the samples. This part of the fixture is silent.

## How-to guides

- To follow a beat from detection to the grid, start with [tempo estimation](src/tempo.ts) and [grid tests](src/beat-grid.test.ts). Run `bun moon run audio:test`.
- To investigate playback timing, compare the [platter processor](src/platter-processor.ts) with the [output capture](src/output-pcm.ts). Use the [sync measurements](../../verification/audio-sync/RESULTS.md) to distinguish audio timing from display timing.

## Reference

| [Public API](src/index.ts)                        | Purpose                                           |
| ------------------------------------------------- | ------------------------------------------------- |
| `openTrack`, `openLineIn`, `openDjMixer`          | File playback, external input and two-deck mixing |
| `estimateBpm`, `estimateBeatOffset`, `trackBeats` | Tempo, first beat and local beat spans            |
| `createAnalysis`, `Signals`                       | Channel waveforms, spectra and band levels        |
| `readTags`, `pictureUrl`                          | Track metadata and artwork                        |

## Explanation

At 48 kHz, a 60 Hz analysis tick spans 800 frames. Each frame holds a left and right sample, so the block takes 1,600 floats. Keep one analyser per signal history. Its output arrays are reused on the next update. Copy any samples you need to compare later.
