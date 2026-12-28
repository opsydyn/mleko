# Carbon · Handoff

[Play Carbon](dist/Carbon-Handoff.html) · [Silent preview](evidence/Handoff.mp4) · [Read the score](Handoff.mleko) · [Compare renders](dist/Handoff-Report.html) · [Language reference](COMPILER.md#carbon-handoff)

Handoff is a standalone Blood/WASM prototype. It compares upcoming musical sections, chooses a shared arrival and transfers the mix, bass and musical clock from one deck to the other. The two visual fields react to the same transition. The main Mleko app and earlier Carbon builds are separate.

![Carbon midway through the demo](evidence/HandoffLive.png)

## First listen

1. Open **dist/Carbon-Handoff.html** locally in a recent Chromium browser. The player contains the engine, score and two example recordings. Set a comfortable level.
2. Open the **A → B · Drop** strip. The map shows both recordings, the selected pair of drops, the alternative and the two gain curves. Choose **Cue mix** beside either pair to start at the fade, or close the map and play from the beginning.
3. Choose **Play both**. From the beginning of the included demo, A plays alone for about seven seconds. The fade then runs for 16 beats. At the drop, B takes over the clock and lands in its original key. The score's pace automation continues on B.
4. Try dragging the crossfader. The transport continues while you control the mix. Choose **Auto mix** to rejoin the score. Press **H** to switch between Handoff and the earlier beat, phrase and key locks.
5. Drop one audio file onto either side, or drop two in A, B order. The browser decodes the files locally at 48 kHz. The analysis uses the audio, without genre or key tags. File support and duration depend on browser codecs and available memory.

The demo evaluates both beat 16 and beat 44 on *Last Ride* against beat 31 on *Night Current*. Beat 44 wins with stronger section evidence and better key agreement across the overlap. A starts fading at beat 15 while B enters at beat 28. The chosen pitch interval is one semitone. The silent pre-roll may move B before you hear it. A vinyl centre without a key label means the current source estimate is unclear.

[Transition map](evidence/HandoffMap.png) · [Score editor](evidence/HandoffEditor.png) · [New lead](evidence/HandoffArrival.png) · [Phone](evidence/HandoffPhone.png) · [Phone editor](evidence/HandoffPhoneEditor.png)

## Write the transition

Open **Edit score → Handoff**. Controls update the highlighted source, and valid edits in the source update the controls. **Apply score** commits a valid draft. **Save .mleko** exports the score without the recordings. The following block belongs inside `carbon` alongside the required lock, phrase and harmony statements.

```mleko
transition(dawn, to: dusk) {
  anticipate: 32beat
  duration: 16beat
  arrive: drop
  harmony: compatible
  tension: gradual
  bass: exchange
  resolve: native_key
  enabled: true
}

on transition.tension { scatter: 0.85, pull: 0.92 }
on transition.resolve { flash: 1, merge: 0.98 }
```

- **Lookahead** sets the search window on the outgoing deck. **Duration** is the number of beats leading up to the arrival. Try a shorter duration if your transition begins near the start of a recording.
- **Arrive on** selects a drop, buildup or breakdown. With no suitable match the outgoing deck stays in front. Use **Phrases** to add matching cues on both recordings. With a weak beat estimate, set a known tempo and origin in **Routing**.
- **Harmony** selects a compatible or exact key relationship. The **Harmony** panel sets the maximum shift and confidence threshold. Correct an estimate with a source key marker. Use `none` to protect a passage from retuning.
- **Native key** spreads the pitch change over both decks during the overlap. Their chosen interval stays constant and the incoming deck reaches its original pitch. **Matched key** leaves the outgoing pitch alone and keeps the new lead transposed.
- **Bass exchange** reduces the incoming bass early and the outgoing bass late. **Blend** keeps both full-range. **Gradual** eases the fader and **Linear** moves it at constant speed.
- **On tension** brings the visual fields together and disperses particles. **On resolve** sets the flash and merge at arrival. **Reduce motion** suppresses these animations.

| Shortcut | Action |
| --- | --- |
| Space, A, B | Play or pause both decks or either one |
| H | Toggle Handoff |
| L, P, K | Toggle beat, phrase or key lock. Handoff needs all three. |
| M | Toggle Auto mix |

Handoff is a single transfer. It does not repeat with the automation cycle. Pause and resume preserve the chosen overlap. The incoming deck continues after the change. Choose **Cue mix** to rehearse again. To reverse the direction, choose **Edit score → Timeline → Clock deck**. The lock and transition follow that choice.

## Verification

[Interactive comparison](dist/Handoff-Report.html) · [Rendered audio measurements](evidence/handoff-audio.json) · [Player checks](evidence/handoff-player.json) · [Continuous playback](evidence/handoff-soak.json) · [Build log](evidence/handoff-build.log)

Seven offline Chromium renders use controlled impulses and isolated tones, with the score supplying known tempo, key and drop references. A separate meter measures each deck on its own output channel. The interactive report lets you compare forward and reverse transfers with a matched-key control.

| Measurement | Result |
| --- | --- |
| Clock transfer on the tempo-ramp render | 120 to 128 BPM |
| Largest separation of the seven overlapping pulse pairs | One sample at 48 kHz, about 0.021 ms |
| Largest measured pitch gap during overlap | 0.44 cents |
| Largest pitch error at the destination | 0.23 cents or less |
| Lowest combined 20 ms level relative to the opening | −0.134 dB |
| Inactive bass attenuation at 48 Hz | About 17.5 dB |

In a separate 22-second real-time run the bundled recordings supplied all the musical evidence. The player went from waiting to mixing to B leading, with no missed or trimmed buffers. Browser tests also exercised 18 viewport sizes, both directions, pause and resume, manual fader control, alternate cues, DSL round trips, invalid drafts and replacement files. The silent preview steps the production clock at deterministic times and captures 240 frames. Its frame rate describes the video export.

These tests cover the selected recordings and diagnostic signals. Key and section estimates can be wrong. Complex arrangements may change key during a fade. Handoff chooses one compromise interval across the overlap. The pitch glide affects whole recordings, including vocals and percussion, and can colour their sound. It does not preserve formants. Output-device latency and listening quality on physical speakers have not been verified.

## Reproduce the build

Use Blood 0.0.19 and Node 24 to rebuild. The browser checks require Python 3 with Playwright and Chromium on the path. Only the optional video export needs FFmpeg and FFprobe.

```sh
sha256sum --quiet -c CHECKSUMS.sha256
BLOOD_NO_VERDICT_CACHE=1 ./build.sh
./verify-handoff.sh --soak
python3 -B tools/handoff-preview.py
```

Check the archive before rebuilding because test logs contain timings. The build passed 100 native tests, 557 JavaScript tests and shared instrument parity checks. It also generates earlier players for compatibility tests. Omit `--soak` to skip the 22-second playback run.

[Project licence](LICENSE) · [Blood licence](licenses/blood/LICENSE) · [Third-party notices](licenses/blood/THIRD-PARTY-NOTICES.md)
