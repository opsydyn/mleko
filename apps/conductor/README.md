# Carbon · Beat lock

[Play Carbon](dist/Carbon-Lock.html) · [Open the score](Lock.mleko) · [Explore the measurements](dist/Lock-Report.html) · [Read the language reference](COMPILER.md#carbon-beat-lock)

This standalone Blood/WASM instrument keeps two recordings in beat phase while their tempos change. Both decks use pitch-preserving time stretching. The visual fields, crossfader, ducking and echoes follow the same musical clock. This experiment sits outside the main Mleko app.

![Carbon running both demo recordings](evidence/LockLive.png)

## Try it

1. Open **dist/Carbon-Lock.html** in a current Web Audio browser. The file includes both demo recordings and the engine. Start at a comfortable volume and click **Play both**. A leads. Its original 133.9 BPM grid and B’s 127.9 BPM grid feed one moving tempo.
2. Watch the ticks under **Beat lock**. The upper row is A and the lower is B. Their full-height ticks reach the centre together. Turn off Beat lock with **L** to see them separate. Turn it on to bring them back together. The ticks show planned grid phase.
3. Press **Lead** on B to follow B’s changing tempo instead. Drag either waveform, pause a deck or loop it. When a deck rejoins, Carbon locates the nearest compatible beat around that playhead. The score follows beat phase across two independent songs. It leaves their bar and phrase numbers independent.
4. Open **Edit score → Routing**. Change **Offset** to 0.25 to put the follower a quarter beat ahead. Change **Pace 2** speed to 1.08 and apply. Return **Offset** to 0 for coincident beats. Remove all three `pace` lines in the source to follow the leader at its natural tempo. Keep `lock` enabled.
5. Drop one local recording on either side or two together in A, B order. Each deck scans its own audio. **Save .mleko** exports the rules. Use the editor or drop a score file to load them again. The recordings, playheads and manual trims stay local to your session.

[View the routing editor](evidence/LockRouting.png) · [View the timeline](evidence/LockEditor.png) · [View the phone layout](evidence/LockPhone.png)

## Performance controls

| Control | Behaviour |
| --- | --- |
| Space, A, B | Play or pause the pair, A, or B when focus is outside an editor or input. A focused button also responds to Space. |
| Beat lock, L | Toggle continuous matching and the repeating pace curve. Both recordings keep pitch-preserving playback even when free. |
| Lead | Change the score clock, lock leader and follower together. |
| − / + | Adjust tempo trim in 1% steps from 0.70× to 1.50×. While locked, both pairs of buttons control the leader. Click the displayed ratio to reset trim. The score curve still applies. |
| Auto mix, M | Follow the score or take over the crossfader. Move it fully toward one side to hear that deck in isolation. |
| Edit score | Change the timeline, routing or text. Apply a valid draft to resume Auto mix. A rejected draft leaves the performance intact. |
| Reduce motion | Hold the main artwork still and hide the moving beat ruler. |

## When a beat is uncertain

- **Free time** indicates insufficient evidence for automatic matching. In **Edit score → Routing**, scroll to **Source grid** and specify tempo in BPM and first beat in milliseconds. Clear either field for automatic detection. A tempo pin replaces drift tracking with a fixed grid on that deck. Leave it empty when you want to follow real tempo changes.
- The follower needs 0.5× to 2× playback speed to lock. Outside this range it runs independently. Try a closer tempo or remove a large trim. Very short clips may contain no matching beat. The player retries as conditions change.
- The browser decodes the whole file locally at 48 kHz. Supported codecs and available memory depend on the browser. Mono is duplicated, and the first two channels of multichannel audio are used. The detector works from the audio without reading genre tags. It can choose the wrong pulse in heavily syncopated, very loose or half-time material.
- Pitch preservation does not guarantee transparent sound. Extreme ratios, dense mixes and sustained chords can smear attacks or change texture. A suspended tab or long main-thread stall may exhaust the queued audio. Speaker latency, hardware performance and subjective listening quality were not verified.

## What was measured

[Explore the plots](dist/Lock-Report.html) or [inspect every sample window](evidence/lock-audio.json). Offline Chromium rendered a dry, centred mix through the actual transport, with each test signal isolated on its own output channel. The first tempo rises from 100 to about 143 BPM as the second falls from 145 to about 104 BPM. The 16-beat pace curve remains active. The attack measurements use the output audio. The pitch run uses the same detected beat grids with steady reference tones.

| Check | Result |
| --- | --- |
| 97 paired clean clicks | Largest separation of one 48 kHz sample, about 0.021 ms |
| 89 paired ringing attacks with noise and an eight-beat rest | Largest separation of six samples, 0.125 ms |
| 440 Hz and 997 Hz diagnostic tones, 119 windows per channel | Maximum absolute pitch error below 0.37 cents |
| [Stretcher sweep](tests/carbon-stretch.test.mjs) | 80 tone and speed combinations from 20–4,000 Hz at 0.5–2× including ramps. Worst sustained error 0.541 cents, worst 400 ms window 2.269 cents |
| [Clock simulation](tests/lock-clock.test.mjs) | 30 minutes with each leader, opposing tempo maps and fractional offsets. Maximum planned phase error below 0.00000001 beats |
| [Browser controls](evidence/lock-player.json) | Twelve viewport sizes, local file replacement, loss of pulse, pinning, looping, leader handoff, score export and re-entry |
| [Real-time loop run](evidence/lock-soak.json) | 90 seconds in muted Chromium with both bundled recordings and visuals. Three wraps per deck, zero unlocked observations in 876 samples and zero scheduling misses |
| [Build and regressions](evidence/lock-build.log) | 89 Blood tests and 496 JavaScript tests, plus shared engine parity for Ice, Lacquer, Phantom Midway and Taffeta |

These results concern controlled signals and the test browser. Musical beat detection on an unfamiliar track is still an estimate.

## Rebuild and verify

Use Blood 0.0.19 and Node 24 with the supplied source tree. The browser checks require Python with Playwright and Chromium on the path. The offline player itself requires none of these development tools.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-lock.sh
python3 -B tests/lock-soak.py
```

Run the checksum command before rebuilding or rerunning tests, since generated evidence includes variable timings. The kit contains the previous scores and shared compiler code for regression coverage. Rebuilding also produces the legacy Carbon player for its original regression tests. Use **Carbon-Lock.html** for this instrument. Only the score needs to change to author a different performance.

See [the DSL and native interface](COMPILER.md#carbon-beat-lock), [project license](LICENSE), [Blood license](licenses/blood/LICENSE) and [third-party notices](licenses/blood/THIRD-PARTY-NOTICES.md).

