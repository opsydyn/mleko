# Conductor Live

[Player](dist/Carbon-Live.html) · [Starting score](Live.mleko) · [Recorded score](evidence/Live-recorded.mleko) · [Decoded picture](evidence/live-picture.png) · [Controls](evidence/live-ready.png)

Record the stage, protected stereo master and score gestures together at **1920 × 1080, 60 fps**. Blood/WASM sets the clock. The player renders and encodes during the performance. This independent build uses the existing Conductor hardware controls. It has its own session slot and requires no installation in Mleko.

## Record a performance

Use current desktop Chromium. The single HTML file includes the engine, renderer, scores, controls and two demo decks. For reliable local storage and audio permissions, run `python3 -m http.server 8088 --bind 127.0.0.1 --directory dist` in the extracted kit and open [Live on localhost](http://127.0.0.1:8088/Carbon-Live.html). For OSC, use `node tools/port-osc.mjs --live` instead. Both options keep processing on the device.

1. Use the demo decks or drop audio onto the decks. Wait for analysis. To play a long set with the short examples, enable Loop on both decks.
2. Leave **Link** and **Live** lit. Press **REC**. Wait for **CAPTURE** before the first cue. Warmup compiles the worker projectors and opens private storage before the recorder starts.
3. Press **Play both**, then ride a fader, adjust a visual lane or use a mapped controller. Recording can also start during playback. The movie strip reports the encoded count and the number of pending pictures. It captures the stage without menus or screen sharing.
4. Press **STOP** and wait for **READY**. **Movie** downloads the finished MKV. **To disk** streams the finished file to a destination chosen with the system picker. Neither requires a second render after a successful live capture.
5. **WAV** saves the uncompressed stereo master. **Session → Export session** saves the source material, editable score, chronological control moves, scene tape and stereo for later rehearsal. Save the movie separately before replacing the take or closing the player. A reopened session supports Cinema's deferred render.

Turn **Live** off for deferred Cinema rendering. Turn **Link** off for stereo only. If the live encoder, projector or movie writer stalls, the movie strip reports the reason. Once the take has been retained, **Movie** can render from its captured stage and audio. Studio monitors and displays can refresh less often than the recording.

## What the file preserves

The AudioWorklet sends the same 24-bit interleaved stereo packets to the WAV writer and live recorder. The private headphone mix stays separate. The [Blood clock](engine/carbon_sync.blood) maps picture number to an absolute microsecond timestamp and a sample offset. It waits for complete intervals and clips the final interval to the exact end of the delivered stereo. It uses 735 samples at 44.1 kHz and 800 at 48 kHz. Fractional intervals at other rates share a single absolute time base. Clock corrections, jumps, loops, master changes and gestures are addressed relative to the delivered samples.

The [live scene reader](src/carbon-cinema.mjs) and [Duplex map](src/carbon-duplex.mjs) interpolate measured inputs and apply accepted gestures at their sample positions. The two-frame lookahead and audio packet buffer allow recent observations to arrive. The master is a freshly rendered sequence of scenes. A delayed meter update, input received after its frame was encoded, reduced motion or stationary transport can cause held values. Save the session to preserve exact move order across repeated beats.

The [live recorder](src/carbon-live.mjs) feeds up to three projectors with independent Blood/WASM instances. An auxiliary [SIMD rasterizer](src/carbon-live-raster.c) accelerates pixels at full size. The portable Canvas path works without SIMD. One WebCodecs encoder requests 20 Mb/s H.264, with VP9 and VP8 alternatives. Video is lossy. The [Matroska writer](src/carbon-matroska.mjs) interleaves stereo, appends the applied UTF-8 **Live.mleko** score at STOP and patches duration and seek information. The score includes comments, control mappings and edits. Review the score before sharing a movie. The MKV can be opened with VLC or mpv.

## Limits and recovery

- A completed Live movie has passed a one-for-one index, timestamp, stereo continuity and final-length check. The recorder never skips a late picture to catch up. More than 180 pending scene and audio packets (three seconds), an omitted encoder packet, a format change or a failed write rejects the live output. A good stereo take and score remain usable independently.
- Hardware, CPU contention, WebCodecs support and disk speed determine throughput. Keep the tab active and the machine awake. During Live the local monitor uses the actual queued pictures at a lower display cadence. The controls refresh independently from the audio worklet. For a demanding show, test the current device first.
- Live requires writable browser-private storage (OPFS). Budget roughly 11 GB per hour at the requested video bitrate and 48 kHz stereo, including a separate WAV. Allow additional room for downloads and sessions. Nine unsubmitted pictures and ten encoder requests are the maximum, even when the scene queue fills. The monitor refreshes less often under pressure. Scene logs, controller history, seek indexes and files grow with duration. Storage exhaustion or an audio device stall can also interrupt stereo recording. Single-score automation currently has the Longplay 64 MiB editing limit.
- The two demo tracks are existing local assets. No network service or external media is required.

## Rebuild and verify

Use Node 24 or later. `node tools/pack-carbon.mjs --live-only` reproduces the self-contained player from the supplied modules. To rebuild the clock, use Blood 0.0.19 in `engine` and run `blood build mleko --target wasm32-unknown --emit cdylib -o ../dist/mleko.wasm`. Rebuild the optional SIMD module with `sh tools/build-live-raster.sh` using Clang and wasm-ld 19. The [hardware sources](hardware/README.md) and bundled controls are included.

Run `./test.sh` for the regression suite. `./verify-live.sh` adds a reference image comparison and a real-time browser test with looping decks. Those checks use Python 3, Playwright, Chromium, FFmpeg and ffprobe. The test uses an offline fixture in a secure origin. It checks every audio and video timestamp, decodes every picture, and compares the stereo bytes and final score to the player exports. Set `SECONDS_LIVE` to change the test length. Long clock and multi-gigabyte marker tests exercise arithmetic and file offsets separately from encoding performance.

## Verification on the delivered build

Tests used muted, offline Chromium on a shared Linux CPU. There was no physical GPU or Mac audio device available. The browser exercised its real AudioWorklet, file storage and WebCodecs encoder. The automated **To disk** test provided a private writable file in place of the native file picker.

| Check | Result |
| --- | --- |
| [Looping two-deck performance](evidence/live-60-loop.json) | 60.311 seconds of 44.1 kHz stereo. 241 gestures. 3,619 decoded pictures at 1920 × 1080 and 60 fps. 3,619 distinct thumbnails and 7,238 matching timestamps. |
| Encoding during that performance | 3,607 pictures encoded before STOP. The last 12 and file finalization took 808 ms. Peak backlog was 56. No transport misses or late starts. |
| [Example session](evidence/Live-recorded.mleko-session) and [download checks](evidence/live-10.json) | 625 pictures and 39 controller movements over 10.408 seconds. Both exports passed byte comparison of extracted 24-bit PCM and the final score. |
| [Missing picture](evidence/live-recovery.json) | With the third encoder callback suppressed, the player refused the damaged stream. Stereo and gestures survived. Deferred Movie recovered all 102 pictures. |
| [Stage comparison](evidence/live-raster.json) | Fourteen pre-compression comparisons, including a 96-member swarm, against the Canvas reference. Minimum PSNR 46.57 dB. Pixel differences remain around antialiased strokes and textures. |
| [Container](evidence/live-mux.log) | Four codec round trips and a 5.05 GB simulated file, including attachment and seek offsets beyond 4 GiB. |

A 60 fps file has one picture per interval of the delivered audio clock. The looping test ran for 60.599 seconds of test wall time before the stop click and recorded 65 device-clock corrections. It preserved every delivered sample. It cannot restore sound never delivered by a device. The [long clock test](tests/live-clock.test.mjs) simulates four hours and ten minutes. Full-duration video recording on physical hardware remains unverified.
