# Acid Man on Mac · 31 December 2026

## Prism with animated eyes

**Both full-screen Countercurrent passes completed all 72 bars with zero
reported xruns, underruns, over-budget fills or gaps over twice the preceding
period.** The earlier xrun and WebKit presentation issue did not recur.
Their causes remain open. These are two captured plays, with no human
listening verdict or continuous frame-rate measurement.

- Tested application source `28d861b7bfcec137a2b1761faf56222440168e82` on a Mac mini
  (Mac16,11, M4 Pro, arm64), macOS 26.6.2 (25G83). Strict signature
  verification passed on the separate test copy. Embedded Chain HTML SHA-256
  `851676584ba951439c0d173e586a8a036452683521053b6feddf0667138a7bc3`.
- Built-in Mac mini Speakers, stereo, 44,100 Hz. Core Audio Play in ⌘J,
  142 BPM, Eco off. Both passes reached bar 72 and rendered 5,366,535
  frames each. Timing comes from the [cumulative ⌘T export](prism-timing.json).
  Actual sizes measure delivery to the app. Neither run reported denied
  real-time scheduling or rejected MIDI events.
- Entered 1920 × 1080 projection before Space, took a single window screenshot
  about five seconds into each pass and waited for natural completion. The
  same full-screen window was present at start and finish. All 11 intermediate
  checks per pass found it on screen with the app frontmost.

| Request | Actual | Callbacks | Xruns | Underruns | Late | Gaps | Max fill ms | Max gap ms | Reduced refresh reads |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 512 | 512–512 | 10,482 | 0 | 0 | 0 | 0 | 1.304 | 11.686 | 41 |
| 256 | 256–256 | 20,964 | 0 | 0 | 0 | 0 | 0.670 | 5.965 | 41 |

| 512 frames · 11:12 GMT | 256 frames · 11:14 GMT |
|---|---|
| ![Prism playing Countercurrent at 512](prism-512.png) | ![Prism playing Countercurrent at 256](prism-256.png) |

### Graphics and regression checks

The [Mleko score](../../../player/AcidMan.mleko) feeds the previous frame
back into the wings before the CRT pass. See [ADR 0080](../../adr/0080-acid-man.md)
for the feedback and eye clocks. An isolated WebGL check froze head motion,
lighting and history, and advanced only q10. Both eye crops changed after
half a beat. Only the right pulse differed at one beat. Both returned to
their starting pixels by beat two. The grin stayed unchanged.

The signed build passed the five dial, transport, sequencer, recorder,
WASM and native bridge checks. Offline comparisons matched all 2,880,000
reference frames at both periods. All 47 Node tests passed. Chrome passed
WebGPU and forced WebGL 2 checks for jam input, projection, resize, focus,
reduced motion and feedback reset. These checks are separate from Core Audio.

## Earlier Acid Man build · before Prism

**One reported xrun in nine complete audio passes.** It occurred on the first
512-frame run. The next eight passes had no reported xruns. Two of those
eight lost full-screen presentation and are excluded from the visual comparison.

### Test identity

- Tested source `6444a342811065c8e1845a41d3bbaa122940ed4f` on a Mac mini
  (Mac16,11, M4 Pro, 24 GiB, arm64) running macOS 26.6.2 (25G83).
- Both sessions used the same signed app bundle. Its embedded Chain HTML
  SHA-256 was `1ea82d2caa4e2278a6cae30eb8cdc5a489c9ec0a96cb0567f9614bc095f262e4`.
- Mac mini Speakers, built-in stereo, 44,100 Hz. Core Audio Play in ⌘J,
  1920 × 1080 projection, Eco off. Countercurrent at 142 BPM, 72 bars,
  5,366,535 rendered frames per pass. No volume changes.

### Core Audio results

Rows follow the [unaltered cumulative ⌘T export](chain-timing.json) in order.
The first three are the original session. Rows 4–9 are the reproduction session.
Actual is the minimum and maximum callback size delivered to the app.
Late means a fill exceeded its period. Gaps counts intervals longer than
twice the preceding period. The nominal budgets are 11.610 ms at 512 and
5.805 ms at 256. No pass reported denied real-time scheduling or MIDI rejection.

| Run | Screenshot during play | Request | Actual | Callbacks | Xruns | Underruns | Late | Gaps | Max fill ms | Max gap ms | Reduced refresh reads |
|---|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | Yes | 512 | 512–512 | 10482 | 1 | 1 | 0 | 1 | 0.807 | 24.577 | 82 |
| 2 | No | 512 | 512–512 | 10482 | 0 | 0 | 0 | 0 | 0.625 | 11.657 | 41 |
| 3 | No | 256 | 256–256 | 20964 | 0 | 0 | 0 | 0 | 0.122 | 5.858 | 0 |
| 4 | Yes | 512 | 512–512 | 10482 | 0 | 0 | 0 | 0 | 0.632 | 11.807 | 41 |
| 5 | No, lost full screen | 512 | 512–512 | 10482 | 0 | 0 | 0 | 0 | 1.157 | 11.707 | 115 |
| 6 | No, lost full screen | 512 | 512–512 | 10482 | 0 | 0 | 0 | 0 | 0.874 | 11.708 | 740 |
| 7 | Yes | 256 | 256–256 | 20964 | 0 | 0 | 0 | 0 | 0.500 | 5.955 | 41 |
| 8 | No | 256 | 256–256 | 20964 | 0 | 0 | 0 | 0 | 0.363 | 6.521 | 41 |
| 9 | No | 512 | 512–512 | 10482 | 0 | 0 | 0 | 0 | 0.897 | 11.675 | 41 |

### Isolated xrun

Run 1 recorded one xrun, one underrun and one 24.577 ms gap. These counters
can describe the same incident. Maximum fill was 0.807 ms, within budget.
There are no event timestamps to tie the gap to the screenshot or the shader.
The desktop workload also varied. The later screenshot runs did not reproduce
the fault. The cause and audibility remain unknown.

### WebKit full-screen behaviour

In runs 5 and 6 the final window check found the 1854 × 1030 Chain window
with a blurred interface and “Click to Exit Full Screen”. Both audio passes
finished. Escape did not reliably restore the controls. Clicking the prompt
returned the studio to Ready. Re-enter projection before playing again.
The timing of the transition and its trigger remain unknown. A diagnostic
screenshot was taken after playback. The symptom remains open.

Use runs 4 and 9 for 512, and 7 and 8 for 256. Each buffer size had a captured
run first, then a valid uncaptured run. Run 4 retained the same full-screen
window at start and finish. Runs 7–9 also retained an on-screen 1920 × 1080
window at 11 intermediate checks apiece. The app lacked foreground focus at
10 of 11 checks in run 9. These are sampled window observations, not a
continuous frame-rate measurement.

| Run 4 · 512 | Run 7 · 256 |
|---|---|
| ![Acid Man during 512-frame playback](512.png) | ![Acid Man during 256-frame playback](256.png) |

### Repeat the comparison

1. Follow [Mac testing](../../mac-testing.md) to build the signed studio.
   Open ⌘J and confirm Countercurrent, 72 bars, 142 BPM and Eco off.
2. While stopped select the buffer size. Click Acid Man, confirm full screen
   and press Space. Let the entire score finish before leaving projection.
3. For a capture run take one screenshot of the full-screen window about
   five seconds after Play. The test used `screencapture -x -o -l "$wid" output.png`
   with the verified window ID. For the paired run take no screenshot.
   Continuous screen recording was outside this comparison.
4. Check the window before exiting, then press Escape and use ⌘T. Save the
   cumulative JSON immediately. Check the newest entry for the expected
   frame count, mode, actual buffer range and counters. Repeat at both sizes.
   Record any audible problem with its time and bar. Track loss of projection
   separately from the audio counters.

### Build and functional checks before Prism

- The signed bundle passed signature verification, all five dials, native
  transport, sequencer, recorder, WASM, Effect Knobs and three bridge checks.
  Offline renders at 512 and 256 each matched 2,880,000 reference frames.
- All 45 Node tests passed across the Acid Man, Chain native, MIDI input,
  native controls and parity suites. Chrome passed the WebGPU CRT and forced
  WebGL 2 paths, including full-screen denial fallback, keyboard transport,
  recording continuity, canvas identity, focus restoration and reduced motion.
- One initial WebGL still-frame comparison failed. Follow-up sampling showed
  stable pixels within listening and answering on both backends. The test now
  compares matching expressions because Astra can answer during reduced motion.
- Earlier development checks covered Escape during Mac playback and the saved
  bar 5 call and bar 6 answer with the answering face in the offline WebKit
  harness. Browser and offline checks do not qualify Core Audio.

## Earlier builds on the same Mac

Before the texture change, `c292a8d` completed two full-screen 72-bar runs.
At 512 the maximum fill and gap were 0.588 and 11.756 ms. At 256 they were
0.237 and 5.887 ms. Both matched the requested callback sizes with zero xruns,
underruns, late fills or long gaps. Individual maxima do not establish a
performance difference.

The following historical Mac results are from 30 December, before Acid Man.
Rows 1–15 used [PR 71](https://github.com/opsydyn/mleko/pull/71) head
`b741bd4fdd83dfa447b0930c35edda5b7914bf0b`. The last two rows used the
wide layout at local revision `e7443e2`. The main window played Pressure
Evolution. Chain played Countercurrent. All rows used 44,100 Hz and reported
zero xruns, late fills, long gaps and scheduling denials. A separate device
property sample read 512 during 256-frame app delivery.

| Pass | Request | Actual | Frames | Blocks | Max fill µs | Max gap µs | End |
|---|---:|---|---:|---:|---:|---:|---|
| main-512-play | 512 | 512–512 | 2646000 | 5168 | 887 | 11685 | complete |
| main-512-rec | 512 | 512–512 | 583388 | 1140 | 882 | 11665 | stopped |
| main-512-replay | 512 | 512–512 | 583388 | 1140 | 889 | 11654 | complete |
| j512-play | 512 | 512–512 | 5366535 | 10482 | 923 | 11706 | 72 bars |
| j512-record | 512 | 512–512 | 5366535 | 10482 | 1700 | 11699 | 72 bars |
| j512-replay | 512 | 512–512 | 5366535 | 10482 | 1539 | 11684 | 72 bars |
| j512-repeat | 512 | 512–512 | 5366535 | 10482 | 916 | 11658 | 72 bars |
| j512-punch | 512 | 512–512 | 259804 | 508 | 879 | 11649 | partial |
| main-256-play | 256 | 256–256 | 2646000 | 10336 | 213 | 5844 | complete |
| main-256-rec | 256 | 256–256 | 589532 | 2303 | 139 | 5834 | stopped |
| main-256-replay | 256 | 256–256 | 589532 | 2303 | 209 | 5830 | complete |
| j256-play | 256 | 256–256 | 5366535 | 20964 | 211 | 5832 | 72 bars |
| j256-record | 256 | 256–256 | 5366535 | 20964 | 225 | 6088 | 72 bars |
| j256-replay | 256 | 256–256 | 5366535 | 20964 | 232 | 5856 | 72 bars |
| j256-punch | 256 | 256–256 | 256988 | 1004 | 222 | 5839 | partial |
| jWide-record | 256 | 256–256 | 5366535 | 20964 | 709 | 5856 | 72 bars |
| jWide512-record | 512 | 512–512 | 5366535 | 10482 | 1794 | 11659 | 72 bars |

The earlier release suite passed 277 Rust tests. Browser parity covered 2,048
button states. The Mac repertoire recalled saved bar 9 at bar 5 and answered
from saved bar 49 at bar 6 at both buffer sizes. Separate prepared two-bar
CLI checks at 512, 256 and three at 128 had zero xruns, late fills, long gaps
or scheduling denials. The interactive app offers 512 and 256 only.

No listening verdict, end-to-end latency measurement, physical MIDI
reconnection or external-interface qualification is claimed. The earlier
Core MIDI inventory had zero sources. A longer repeated set with timestamped
capture and focus events would help investigate both open observations.
