# Local file selection during a DJ set

The original rehearsal supplied each replacement MP3 to Playwright as a byte buffer. Playwright 1.65 constructed a File inside the page with atob, Uint8Array.from and DataTransfer. That work shared the thread that submits Program frames. Passing a local path uses Chromium's DOM.setFileInputFiles. Each replacement has a distinct name pointing to the same fixture bytes. Widmo still reads and decodes the MP3, analyses it, replaces the deck, warms a preset, seeks and resumes the mix.

## Controlled reproduction

Two 65-second runs exercised 12 swaps, five seconds apart, at 1920 × 1080 on the same production bundles. Both used Chrome's sampling CPU profiler, two playing decks, 750-second starting tracks and 180-second replacement tracks. The audio output was silent. A short unit-test run overlapped the latter part of the local-file profile. A separate local-file run without CPU profiling also recorded zero late frames during the swaps.

| Observation | Injected MP3 bytes | Local MP3 file |
| --- | ---: | ---: |
| Swaps with at least one interval of 25 ms or longer during track selection | 12 / 12 | 0 / 12 |
| Near-33 ms intervals during track selection | 8 | 0 |
| Near-50 ms intervals during track selection | 4 | 0 |
| Intervals of 25 ms or longer outside the marked replacement sequences | 1 | 2 |
| Sampled main-thread time under Playwright's setInputFiles across the run | 508 ms | Below sampling resolution |
| Mixed-pixel disagreements | 0 | 0 |

The action timestamps are elapsed browser milliseconds. The track interval begins immediately before file selection and ends when the driver observes the new track name. The preset interval ends when the new preset is confirmed. The controls interval ends after the tempo change, seek, playback restart and return to centre. A late frame is classified by its ending timestamp. The heavily sampled upload stack and the controlled change in cadence identify test-driver overhead in the original swap result. Timing is measured at GPU submission.

[Injected capture](injected.json) · [Local capture](local.json) · [Injected CPU profile](injected.cpuprofile.gz) · [Local CPU profile](local.cpuprofile.gz) · [Unprofiled local capture](local-unprofiled.json)

To reproduce the pair, run these commands from the worktree root with a production build.

```sh
WIDMO_QUICK_SWAPS=1 WIDMO_BUFFER_UPLOAD=1 WIDMO_PROFILE=/tmp/injected.cpuprofile node verification/audio-sync/long-browser.mjs apps/playground/dist /tmp/injected.json 65 dj-set
WIDMO_QUICK_SWAPS=1 WIDMO_PROFILE=/tmp/local.cpuprofile node verification/audio-sync/long-browser.mjs apps/playground/dist /tmp/local.json 65 dj-set
python3 verification/dj-mode/set-analysis.py /tmp/injected.json /tmp/injected-summary.json
python3 verification/dj-mode/set-analysis.py /tmp/local.json /tmp/local-summary.json
```

The default hour uses local files, starts replacements after ten steady minutes and spaces them one minute apart. The prior hour capture remains available in the [DJ verification report](../RESULTS.md).
