# Perform on Mac · 31 December 2026

[Performance surface decision](../../adr/0081-performance-surface.md) · [Mac testing guide](../../mac-testing.md)

## What a player sees

[Countercurrent on the Mac](perform.png) shows the 1280 × 860 content area during native playback. [The wider duet at bar 6](repertoire.png) shows the 1854 × 998 layout in WebKit with the offline Rust host. The width allows the pad bank and sequencer to sit to the right of the two voices.

Perform keeps Stop, 12 dials and 16 pads in place as recording begins, a bar is marked, the take stops and replay starts. The desktop layout checks apply to Perform. Expanded editing, history and phone layouts may scroll.

## Core Audio

Mac mini (Mac16,11, Apple M4 Pro), macOS 26.6.2, built-in Mac mini Speakers at 44,100 Hz. The signed app ran Countercurrent at 142 BPM with Eco off, Perform visible and Acid Man in its bezel. The final 512 run used 1280 × 860 content. The [final 256 run](wide.png) used 1854 × 998 content. Each completed Play covered 72 bars and 5,366,535 frames. The [⌘T report](chain-timing.json) records the callbacks received by the app.

| Run | Request | Observed | Callbacks | Xruns | Underruns | Over budget | Gaps >2 periods | Max fill ms | Max gap ms |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Default | 512 | 512–512 | 10482 | 0 | 0 | 0 | 0 | 0.924 | 11.707 |
| Wide | 256 | 256–256 | 20964 | 0 | 0 | 0 | 0 | 0.226 | 5.863 |

Neither run reported denied real-time scheduling or rejected MIDI events. One still of the app window was captured about eight seconds into each pass. There was no continuous capture or live accessibility tree walk during these two runs.

### Interrupted attempt and retest

A separate pre-fix 512 attempt ended at a displayed 1:29 during an accessibility tree inspection with concurrent build and test work. Chain Studio showed “The native audio engine stopped responding.” This is the existing 12-second bridge watchdog. The run produced no timing export and has no known xrun count. It is excluded from the table. The new assistive click handler fixes a separate activation problem. It leaves the watchdog and audio path unchanged.

On the preceding build with the assistive click fix, [three complete passes](inspection-timing.json) had zero xruns, underruns, over-budget callbacks or long gaps. The first two ran at 512 and 256. The third repeated 512 with a full accessibility tree read at 1:29. It showed bar 53 playing and finished at bar 72. The timeout did not recur. The cause remains open.

The final build also corrects a separate visual mismatch. Acid Man showed an answer from saved bar 49 while the LCD only recognised plan and live MIDI replies. The WebKit test reproduced the missing REPLY indication and now checks the display during the recalled answer.

## Other evidence

- Tested application source `74245d172dedf4fcff9ea072c8e4af47dcb76646`. Embedded Chain page SHA-256 `2ba16d822bf4b70267d5115c29f6c4b317409ce18322fd3546d06acb2c55501b`. Standalone Chain page SHA-256 `97196666d992f20233aa3d176860cffa17ae1e644553afa159cb733cb96ed062`.
- Strict code signing check, five dial checks, native transport and recorder, three WebKit bridges and 2,880,000 identical offline frames per buffer size. All 86 Node tests and 18 standard Rust desktop tests passed. The separate WebKit host ran through the browser driver.
- Chrome passed all nine sizes in [check_perform.py](../../../player/check_perform.py). The fixed controls fit at each size, including 800 × 560 and 1280 × 720. Chrome and WebKit passed the rail keyboard checks. The Chrome display checks passed on Mleko CRT and the WebGL2 fallback.
- WebKit with offline Rust verified the same 29 landmarks at 1280 × 860. Saved bar 9 supplied the call at bar 5 and saved bar 49 answered at bar 6. The test covered G2, solo, cancelled save, recording, replay, A/B audition and loop export. Chrome verified both punched takes survived Clear in exported History.
- Human listening, physical MIDI and VoiceOver use remain unverified. A macOS AXPress activated the new build's view selectors, buffer choice and Play. An earlier build accepted the pointer click but missed AXPress on Play.
