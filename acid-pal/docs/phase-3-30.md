# Phase 3.30 · Live conductor

Phase 3.49 updates the original fixed cycle with [adaptive four-bar direction](phase-3-49.md).

## Hear the pass

Conductor.wav is a 16-bar, 142 BPM mono listening copy at 48 kHz. Start at low volume. The fixture uses two existing Jam 01 phrases with scripted inputs. The Rust conductor runs in the same WebAssembly engine as the live player.

| Time | What happens |
| --- | --- |
| 0:00 | The written opening plays under guidance. Ghost enters on bar 2. |
| 0:06.76 | Bar 5 begins the build. Slingshot is queued near bar 6 and waits for the drop. |
| 0:13.52 | Slingshot enters on bar 9 with an accent lift. |
| 0:18.59 | The fixture holds cutoff at 125 Hz and resonance at 0.93. Listen for the accent to back off. |
| 0:21.97 | The holds release near bar 14 and automatic guidance resumes. |
| 0:25.35 | Cut Queue hands the final bar back to the written score. |

The unquantized 256-frame recording and 509-frame replay matched across all 1,298,268 samples including the stop fade. The take has 668 effective control movements. The 24-bit WAV rounds samples for listening.

## Play it yourself

Open **Chain-3.30.html** in a desktop browser. Choose **Jam 01**, then **Play** or **Rec**. Press **Conduct** on the live deck. The lit button reads **Guiding**. It starts off for each pass. No model, login or network is required.

- The cycle follows the song's bar numbers. It opens on 1–4, builds on 5–8, drops on 9–12 and returns on 13–16. The loop of control values continues every sixteen bars until the song ends or you cut guidance.
- Try **Slingshot** during the build with an empty queue. Check the scheduled bar shown by the deck. A reply stays on the normal queue when the delayed phrase cannot fit. Every entrance and possible exit must pass slide validation.
- Turn a knob to override that lane. A low held cutoff reduces automatic accent. Held resonance above 0.88 restrains the automatic cutoff rise. Release a knob to return it to guidance or the score. Decay and envelope modulation remain under written or human control.
- Press **Guiding** again or **Cut Queue** to disconnect Auto Link, cancel future replies and release guided lanes. The sounding bar finishes. Manual pattern launches also take priority. Esc stops audio.
- One empty bar is preserved. On a second consecutive all-rest bar a safe, previously heard bank pattern may return for one bar. Cut guidance for an intentional longer break. This does not repair device dropouts.
- **Open** Conductor.take.json and press **Replay** for the exact performance. Conductor.history.json includes a promotion of bars 1–16 and its restorable source session. Editable score points sample the downbeat. The session retains all movements.

## Reproduce

From the source directory build the arrangement CLI and player, then run the fixture with a copy of the included Jam-01.history.json.

```sh
cargo build --release --locked --features arrangement
cargo test --release --locked --features arrangement --test arrangement --test allocations --test history --test song_review --test mcp
cd player
npm run studio
node chain.mjs
npm run test:parity
node record-live.mjs Jam-01.history.json Conductor --conduct
```

Set ACID_PAL_CONDUCT to the Jam 01 history path and run `python3 check_song_history.py` to exercise the live controls in Chromium. Use ACID_PAL_CONDUCT_TIMING instead for the four-pass timing comparison. With the packaged Linux CLI the local session helper can also prepare a workspace for Astra.

```sh
python3 Source/acid-pal/tools/astra-session.py JamLab Jam-01.history.json --pal Linux-x86_64/acid-pal
```

## Timing and limits

The four short cloud Chromium runs used Jam 01 and Ghost in the order off, on, on, off. Chromium used 48 kHz and 128-frame worklet blocks for a 512-frame request. Its playback statistics reported 2, 4, 1 and 6 underruns respectively. All four runs had at least one underrun. See Analysis/conductor-timing.json for block counts, latency and status reads. These observations do not establish causality or a hardware latency guarantee.

Separate Rust tests use 143 BPM, 65% swing and 44.1 kHz to exercise nonintegral boundaries. They compare captures with 128- and 512-frame input blocks and replay them at 509 frames. The allocation test covers live guidance, queuing and cancellation. Hardware xrun validation, TB-303 calibration and Mac work remain open.
