# Ten-minute MilkDrop sync and frame cadence at 1080p

Measured on 2 December 2026 on the Apple M4 Pro with Chrome 158.0.8127.107. Each route ran for ten minutes in real time against Widmo’s production playground at `55e4640`. The preset rendered at 1920 × 1080 throughout. [Raw samples](long-1080p-raw.json) · [Per-minute results and individual long frames](long-1080p-summary.json)

| Measurement | File playback | Generated line-in |
| --- | ---: | ---: |
| Observed duration | 600.2 s | 600.2 s |
| Audio pulses with a matching bright frame | 592/592 | 592/592 |
| Extra bright transitions | 0 | 0 |
| Audio-to-visual offset, median / p95 / worst | 11.60 / 22.00 / 48.33 ms | 12.00 / 21.58 / 31.19 ms |
| First / last minute median offset | 11.40 / 11.77 ms | 11.79 / 11.42 ms |
| Fitted change per minute, all pulses | -0.027 ms/min | +0.002 ms/min |
| Frame intervals observed | 36,006 | 36,013 |
| Frame interval, p99 / worst | 16.8 / 50.0 ms | 16.8 / 33.3 ms |
| Intervals in the 33.2–33.5 ms band | 3 | 2 |
| Intervals spanning three or more refresh periods | 1 | 0 |

The 33 ms interval recurred three times during file playback and twice during generated line-in. The 50.0 ms file interval occurred 0.36 seconds after start. A separate file pulse at about 481 seconds took 48.33 ms to reach GPU submission, followed by two consecutive intervals above 33 ms. Neither route showed a sustained increase in offset over the ten minutes.

![Median and 95th percentile offsets by minute, with the time of each long frame below](long-run-drift.png)

## What was timed

The project’s three-level blur fixture draws a warp, six blur passes and a final composite. A small patch at the center switches from black to red when the preset’s MilkDrop bass register crosses a threshold. An asynchronous copy of one rendered pixel verifies transitions. The probe also periodically checks the pixel between transitions. The result JSON records every read, its expected color, the observed value, the frame number and the later readback completion time. [Marked preset](long-preset.milk) · [Original preset](../fixtures/blur-pyramid.milk)

A 52 ms burst of 1 kHz tone recurs about once per second. File playback uses a decoded MP3 through the normal platter and fader. Line-in uses a generated MediaStream through the application's capture and analysis code. An independent AudioWorklet timestamps the first above-threshold sample on each route. The offset is the audio-context time at submission of the bright frame minus the sample onset. A positive value means the frame was submitted after the sample. Pulse pairing requires a unique visual onset within 250 ms in either direction.

Cadence comes from the animation timestamp at every observed application frame submission. The raw file retains the complete sequence, delta-encoded in tenths of a millisecond. The p95 and p99 use nearest rank. The 33 ms count covers 33.2–33.5 ms. The JSON also counts intervals by the nearest number of 60 Hz refresh periods and records whether a long interval immediately followed an observer readback.

Each route ran once. Drift is estimated from the change in offset over the run, with a least-squares fit to the individual pulse offsets. The summary also gives per-minute medians, a fit after the first 30 seconds, and the median of the slopes between pairs of minute medians. These timing estimates cover this preset, machine and run length.

## Physical speaker-to-display timing

The C920 microphone at the listening position recorded sound from the Mac mini speakers while its camera sampled light from the primary Dell U2422H. Both routes and the subsequent reference segment used one uninterrupted AVFoundation capture. File playback ran in Widmo. For the live-input run, a separate system player played the same MP3 through the same speakers and Widmo received the signal from the Yeti stereo microphone. This measures the additional acoustic and capture path of the Yeti. An electrical line input from a mixer would require its own measurement.

| Measured at the C920 | File playback | Speaker-fed Yeti |
| --- | ---: | ---: |
| Optical pulse rises identified | 30/30 | 30/30 |
| Clean sound/light pairs used for onset timing | 19/30 | 12/30 |
| Median light arrival after sound arrival, as timestamped by the recorder | +43.6 ms | +100.9 ms |
| Median lower and upper bounds from frame and audio-window sampling | +24.9 to +62.3 ms | +82.3 to +119.6 ms |

The Yeti path showed **57.3 ms more delay** by the difference between the route medians. Restricting the comparison to the ten pulse IDs with clear onsets on both routes gives a median difference of 52.7 ms. A fixed recording bias cancels in the route comparison. These are estimates for this setup and microphone placement.

The physical trials used 30 irregularly spaced 115 ms tone bursts and a camera-visible white marker driven by the same bass threshold as the long run. Its width and height were enlarged to 36% of the visualization. The browser viewport was 1200 × 919 CSS pixels on the 1920 × 1080 Dell. The separate ten-minute benchmark used a 1920 × 1080 render target. A coded locator identified a candidate at (430, 170) in the 640 × 480 camera view. Independent matching of the irregular pulse pattern confirmed the region for both routes. Audio levels were measured in 4 ms blocks and optical edges were bracketed by neighboring 30 fps frames. The analysis excludes broadband onsets obscured by room transients. The Yeti also triggered extra marker transitions in the room. [Per-pulse brackets, exclusions and fixture hashes](physical-observations.json)

The intended clapper calibration produced no identifiable sound/contact pairs at the measured region. The physical offsets include any difference between the C920 camera and microphone timing. The sampling bounds apply to edge timing within the recording. Absolute speaker-to-display latency carries additional uncertainty from the recorder bias.

The original 176-second capture contains 44,001 timestamped microphone RMS readings and 5,269 timestamped readings of average brightness in the camera region. Both routes and the unsuccessful reference segment are present. The hashes in the observations identify the capture, the stereo MP3 played on both routes, and the white marker preset. [Numeric capture](physical/capture.json) · [Stimulus MP3](physical/pulses.mp3) · [Pulse schedule](physical/pulses.json) · [Physical preset](physical/marker.milk)

## Verify the recorded results

Run these commands from the repository root. The first two reproduce the ten-minute summary from the recorded frames and pulses. The third checks the physical measurement against the original sensor readings.

```sh
python3 verification/audio-sync/long-analysis.py verification/audio-sync/long-1080p-raw.json /tmp/widmo-long-summary.json
cmp /tmp/widmo-long-summary.json verification/audio-sync/long-1080p-summary.json
python3 verification/audio-sync/physical/replay.py
```

## Repeat the browser measurement

Use a checkout of the measured revision `55e4640` for the original playground build. Build the playground there with `bun run build`. Run the retained probes from the repository containing this report with the workspace dependencies, Chrome and ffmpeg available. Pass the appropriate build directory when testing another revision.

```sh
node verification/audio-sync/long-browser.mjs /path/to/playground/dist /tmp/widmo-new-raw.json 600
python3 verification/audio-sync/long-analysis.py /tmp/widmo-new-raw.json /tmp/widmo-new-summary.json
```

The raw JSON contains hashes for the MP3, preset and built JavaScript. [Earlier short-run measurements](RESULTS.md)
