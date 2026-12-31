# 3.61 · Jam with Astra on Mac

Press **⌘J** in the desktop app. The **Chain Studio** window starts on Countercurrent. In **Perform**, choose **Jam with Astra** beside Rec. The keyboard arms after the selected live personality route starts. Use **A S D F G H J K**, Shift for accents, overlapping notes for slides and Esc to stop. Lower your monitoring level before starting.

Astra's live conductor runs locally. The shortcut records with Direct, Space, Memory and Develop. Memory learns from this pass. Using saved preferences still requires **Use Memory**. **Off** disarms input, **Cut Queue** stops live direction and **Stop** ends the take. To select a MIDI controller instead, follow [the Mac guide](mac-testing.md). No agent, credentials or remote model are required for the duet.

## Jam with Acid Man full-screen

Choose **512** or **256** before starting. Click Acid Man and let the
display expand. Press **Shift+R** to start **Jam with Astra** without
leaving projection. **R** alone starts an ordinary recording. **Esc**
returns to the instrument while the take keeps running. Press **Esc**
again to stop. A loaded take disables both record shortcuts until you
clear it. Save it first if you want a separate file.

## Share an ending

Start **Jam with Astra** with Hypnotic first. On a fresh Countercurrent
take, use four short taps a beat apart and accent **S** with Shift.

| Bar | Player | Listen for |
|---|---|---|
| 1 | A S D F | Your opening figure |
| 2 | Leave space | Astra's answer |
| 3 | A S D G | Keep her opening and change the landing |
| 4 | Leave space | The memory display shows **SHARED · BAR 03** |
| 5 | A S D F | Bring back the original figure |
| 6 | Leave space | **REPLY FROM 03** and the G you introduced |

The new personality may add a note or move the G by an octave. Try a
different figure, then bring the first one back. Use **Forget** to clear
these associations while staying armed. Use **Keep Bar** or save the take
to keep a performance you like. [How shared motifs work](adr/0084-astra-shared-motifs.md).

## Try a pickup

In Astra 6.4, start **Jam with Astra** with Hypnotic first. Play **A**
one sixteenth before the bar line. Continue with **Shift+S**, **D**, **F**
a beat apart. Leave a bar free. Listen for Astra to give you the whole
continuation bar, then bring the A back with your accent on S. Repeat
starting on the downbeat. Both should sound like a single exchange.
Try overlapping A into S, then releasing it early. For an A/B comparison,
switch Space off on a separately armed Direct pass.

With a longer pause after the pickup, the next line should stand on its
own. If you jump back in just before the reply downbeat, Astra yields
when the new attack reaches the conductor in time. A reply already playing
finishes its bar. See [the timing rules](adr/0083-astra-phrase-awareness.md).

## Try two calls

Start **Jam with Astra** with Hypnotic first. On four even beats of a
bar, tap **A S D F**. Hold **Shift** for **S** only. Leave the following
bar clear for Astra. Repeat with **Shift** on **D** instead. Listen for
the emphasis to move with your finger. Keep the taps short so Space has
room to answer.

Now vary a short tap and a longer one. Try overlapping two keys during
Peak Time. Astra can slide between neighbouring attacks or stretch a
note into a free step. Crowded passages can lose notes when Space protects
your part. Use **Keep Bar** on an answer you like. Replaying a saved take
keeps its original phrasing. See [how replies work](adr/0082-astra-phrasing.md).

## What changed

| Area | Original desktop session and ⌘K | Chain Studio in ⌘J |
| --- | --- | --- |
| Instrument | Five voice dials, step editing and transport | Shared Effect Knobs controls plus Astra and player strips, levels, mute and solo |
| Playing | One score and performance recorder | Live Evolve, four personalities, keys or explicitly armed Core MIDI, call and response, Space, motif development and repertoire |
| Arrangement | Pattern edits | Bar chain, fill, latch, return, sections, ramps, hand turns, punch and replay |
| Versions | Score and take files | Checkpoints, favourites, preferred takes, passage A/B, proposals, scene merge, transition audition and approval |
| Files | Local performance open/save and WAV | AppKit pickers, score, phrase, project, history, take and timing files, loop, stem, DAW and Live ZIP exports |
| Agent | No live proposal inbox | Load Replies and Auto Link to a user-selected MCP project. Run the agent separately. |

⌘J embeds the web studio's actual Effect Knobs UI in a local WKWebView. It requires no localhost service. The desktop performance session and ⌘K stay synchronized with one another. They do not mirror Chain Studio. Use a saved score or take for interchange. The independent browser page also has its own project state.

## Audio and timing

- Play, Rec, Replay and Punch use the Rust Chain on the default Core Audio device. Select **512** or **256** while stopped. The display shows the device rate and last callback size. Eco changes screen refresh only. Use a float32 output at 44.1–96 kHz. The first pair carries the mono signal, with additional channels silent.
- Punch requires the recording's sample rate. Replay can adapt to a different rate. The first saved favourite uses its recording clock for the backing side of A/B, including fractional bar boundaries.
- Listen, favourite A/B and Buffer render PCM in a local worker and schedule it via Web Audio. Buffer retains its 48 kHz and memory limits. Offline exports use the shared worker. These paths do not measure the native callback.
- **⌘T** in the Chain window copies the last 32 timing entries. **Timing** saves the same report. Filter for `engine = coreaudio`. Inspect requested frames alongside actual minimum and maximum. Compare `reported_xruns`, `over_budget`, `gaps_over_2x`, `rt_denied` and `midi_rejected` independently. A zero driver count alone cannot establish glitch-free playback.
- Save to a fresh filename. Cancelling leaves the current edits or recording unsaved. Filesystem paths stay in AppKit. Use **Save History** before closing or replacing the app. Availability of recovery data can vary with WebKit and the install location.

## Recheck

Build on a Mac using [the Mac instructions](mac-testing.md). For the device-free checks, run from `acid-pal/` with dependencies installed.

```sh
cargo test --release --locked --features studio,arrangement --bin acid-pal-studio
cargo test --release --locked --features studio,arrangement --lib --bin acid-pal --test desktop --test studio --test studio_takes --test evolution --test allocations --test arrangement --test mcp --test history --test song_review --test punch --test sections
npm --prefix player run studio
ACID_PAL_MAC=1 npm --prefix player run chain
npm --prefix player run test:chain:native
npm --prefix player run test:parity
python3 player/check_native_chain.py
```

The last check needs Python Playwright with WebKit. Point `ACID_PAL_REPERTOIRE` at the folder containing the demo's `Repertoire.history.json` for the call and answer test. Set `ACID_PAL_STEPWISE=1` to use the individual controls. The driver substitutes a device-free clock and file dialogs and exercises the real Rust command queue, DSP and take serialization. Its timing values are synthetic. The optional Linux null-device test is separate.

See [ADR 0078](adr/0078-mac-chain-studio.md) for the boundaries and [Countercurrent](phase-3-60.md) for the musical examples. Test the final app on a Mac for window focus, storage, file panels, controller hot-plug, perceived MIDI latency and hardware xruns.
