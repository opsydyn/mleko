# Play local tracks from a platter model in an audio worklet

Accepted, 2026-12-01. Revises the playback half of [0002](0002-local-files.md); decoding, the 48 kHz clock and the file pickers stand.

## Context

The player starts an `AudioBufferSourceNode` at an offset and computes the playhead from the context clock. That is exact for play and pause, but the jog wheel can only move the playhead by stopping the node and starting another, so a scrub is a string of restarts with clicks between them. A buffer source cannot run backwards or follow a hand.

## Decision

Model playback as a platter: a position in the decoded buffer, a rate, a motor that is on or off, and a hand that may be holding it at a target position. The motor pulls the rate toward 1 or 0 over a short spin-up; a hand overrides it and the rate becomes whatever closes the distance to the hand's target, forwards or backwards. One audio worklet processor renders the buffer at that rate with linear interpolation and reports its position to the page.

The model is a pure function over plain arrays in `packages/audio`, so it is tested without a browser. The worklet file only adapts it to the audio thread. The page keeps the last reported position, and the analyzer reads the buffer at that position as before, so what is drawn follows what is heard through a scratch. The filter and gain stages stay after the platter.

## Alternatives

- **Keep restarting a buffer source.** No new moving parts, but it cannot play backwards and clicks on every restart.
- **Drive `playbackRate` on a buffer source.** Smooth for forward bends, but browsers do not play a negative rate, so pulling the record back is impossible, and the playhead would have to be integrated from scheduled rate changes.
- **A sample-accurate scratch engine with band-limited resampling.** Better sound at extreme rates; more than a visualiser's transport needs now.

## Consequences

- The worklet holds its own copy of the decoded channels, so a loaded track costs about twice its PCM size in memory. Sharing one buffer needs cross-origin isolation, which the playground does not set up.
- The playhead the page sees is the worklet's last report, a few milliseconds old, not a value computed from the clock. Tests that step frames while paused set the position from the page, so they stay exact.
- Linear interpolation aliases at high scratch speeds. Acceptable for a transport; revisit if the audio itself becomes the product.
- The worklet module must be loaded before a track is opened. A browser without audio worklets cannot play a track; the visualiser still runs on its built-in signal.

Review this when live input or more than one deck is added, since both change who owns the playhead.

## Playback fidelity and live input · 2 December 2026

The audiophile playback requirement revises the sample read above. After spin-up the old motor settled half a sample off the decoded grid. Linear interpolation then cut a 20 kHz tone by 11.74 dB during ordinary Play. Keep the platter’s spin and scratch response. As the motor reaches 1×, ease onto the nearest source sample and copy decoded stereo samples directly. Filter Off routes the platter straight to the fader. [Platter tests](../../packages/audio/src/platter.test.ts) · [Before and after measurements](../../verification/audio-sync/RESULTS.md)

During playback, feed MilkDrop and the meters from the stereo signal that leaves the fader. The filter, mute, reverse motion and spin-down are already present in those samples. Use the output-device timestamp, when available, to select the 800-sample window and match its end to the platter’s reported track position. The silent sink and browsers without a usable output clock use the latest rendered window. A paused cue or manual step can preview the decoded file at the selected position. The meters continue to read the output. [Audio-to-visual binding](../../apps/playground/src/first-light.ts) · [Output history and clock](../../packages/audio/src/output-pcm.ts)

A connected line input owns the live picture and meters. Loading a local track or reaching its end leaves the live picture running. Unplugging returns control to the local transport. The capture path feeds analysis only, so an external player can retain its own output chain. [Line-in browser regression](../../apps/playground/browser/line-in.spec.ts)
