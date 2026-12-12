# Mleko roadmap

Updated 12 December 2026

**Next up — qualify a full performance.** Establish how long Mleko can keep the music and picture together under real playback conditions. Use those results to prioritise the five goals below. This is planned work. The [renderer evidence](verification/mleko-balanced/RESULTS.md) covers short tests on one Apple GPU and Chrome.

## 1. Musical responsiveness

Make MilkDrop follow the music the listener hears. Use the output playhead for files and DJ mixes, and account for the actual monitoring route on line-in. Preserve flat normal-speed playback and keep analysis off the audible signal path.

- Measure musical attacks and visual responses at startup, after seeking, during tempo changes and after changing devices. Report median, p95, worst offset and drift over time for each route.
- Repeat the [speaker-to-display test](verification/audio-sync/LONG-RUN.md) with a calibrated sound and light reference. Record the microphone, speaker, display, distances and capture uncertainty. The earlier C920 offset remains unresolved.
- Compare against the [audio fidelity measurements](verification/audio-sync/RESULTS.md). Report browser submissions, physical light and audible output separately. Count missed and extra flashes alongside latency.

## 2. Seamless transitions

Make a preset change feel like part of the track. Prepare the incoming preset while the current picture stays live. Let the listener choose an immediate change or a blend over a musical interval.

- Test slow builds, sharp cuts, silence, tempo changes and large differences in brightness. Preserve the outgoing image if the incoming shader fails.
- Exercise repeated selections, cancellation and reversal at 1080p and 4K. Check for unintended black frames, flashes, stalls and audio gaps. Record the peak GPU memory while both presets are active and confirm resources are released.

## 3. DJ integration

Build on [Match BPM and the shared Program output](docs/adr/0008-dj-mode-program-output.md). Match BPM adjusts tempo. Beat alignment and phrase timing need separate controls and evidence.

- Offer optional beat- and bar-aligned visual transitions, following the audible deck or mix. Show the timing source and allow immediate manual takeover. Keep cue monitoring isolated from the audience output.
- Verify phase and visual timing through hot cues, nudges, pitch changes, half-time corrections, crossfader reversals and switching between DJ and Disco. When the beat grid is uncertain, keep manual mixing available.
- Extend the [DJ measurements](verification/dj-mode/RESULTS.md) with two real tracks, two demanding presets and a recording of the resulting mix.

## 4. Reliability

Support uninterrupted sets lasting hours. Run the following sequence in one browser session without reloading. Save per-minute measurements, events and the build revision. Use the actual supported rendering path for each mode and record any fallback.

| Planned run | Duration | What to verify |
|---|---:|---|
| Demanding 4K Player presets | 60 min | Compare reference and Balanced, including Flower, Fractal Jellyfish and Work with Lines of Code |
| Continuous preset changes | 30 min | Blend, interrupt, reverse and recover from a failed load |
| Two-deck DJ mix | 30 min | Match BPM, cue, crossfade audio and visuals, and replace tracks |
| Fullscreen Disco | 30 min | Hide and restore controls, resize, exit and re-enter fullscreen |
| Line-in | 15 min | Monitor a real input, interrupt it, reconnect and verify recovery |

For this 165-minute run, count audio dropouts, freezes and lost devices. At 60 Hz report frame times against 16.67 ms, list intervals near 33 ms or longer and inspect clusters. Compare the first and last minutes for drift, memory growth and resource counts. Investigate any audible interruption, persistent drift, unbounded growth or failed recovery before claiming endurance. Preserve raw evidence and repeat failures in isolation.

Repeat on a lower-memory GPU and another supported browser. Evaluate adaptive quality only after measuring sustained frame cost, display size and memory pressure. Retain manual quality selection, avoid rapid switching and protect audio continuity.

## 5. Accessibility and browser reach

Make the experience usable directly in a browser across different devices, input methods and visual preferences.

- Check keyboard-only operation, visible focus, VoiceOver announcements, high contrast, zoom and touch targets. Verify users can always restore hidden Disco controls and exit fullscreen.
- Provide a low-motion option, clear warnings for flashing imagery and a way to pause visuals without interrupting the audio. Test these preferences through preset and mode changes.
- Exercise WebGPU unavailability, memory pressure and denied audio permissions. Explain what is unavailable, offer a recovery action and keep supported playback controls usable.
- Record browser, GPU, display resolution, refresh rate and assistive technology for each result. Include manual listening and viewing checks alongside automated tests.

## Current renderer baseline

[ADR-0014](docs/adr/0014-resolution-independent-rendering.md) records the approved opt-in Balanced mode. Authentic stays the default. Preserve the 552-preset comparison and the [Balanced study](verification/mleko-balanced/RESULTS.md) when assessing changes. The exact 2× path adds about 190 MiB of colour textures at 4K. Wider scaling and automatic quality selection remain future work.
