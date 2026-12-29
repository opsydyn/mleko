# Synapse Studio

Run this from the extracted kit with Node 24. In the Conductor checkout first run `npm run synapse:build` from `apps/conductor`.

```sh
node synapse/studio/server.mjs synapse/correction/rules.mjs
```

Open the private loopback URL printed in the terminal in Chromium. The default port is 8782. Keep the token private. Stop with Ctrl+C. The supplied rules run offline. Omit the rules argument to use the local Ollama configuration. Only supply trusted modules as they execute on your machine.

## First audition

1. Open **Compare mix & reference**. Choose both files and approve analysis. The supplied score allows 128 MB and 10 minutes per file. Audio stays in the browser. You can use **Local suggestion** without sharing a report. Review the text before sharing findings with any configured agent.
2. Click a matched passage in either waveform. The upper scale follows the mix. The reference fills the same width on its own time scale. Highlights show the match even when sections change order. During editing, choosing another matched phrase includes it in the stage.
3. Choose **Local suggestion** or **New stage**. With **Write point** off, turn an unautomated knob to change the stage target across phrases. A neutral stage needs an audible target and a nonzero wet curve.
4. Choose the knob label, enable **Write point**, click the amber graph to choose a time and turn the knob or enter a number. The first edit anchors both ends to the current target. Writing at an existing time replaces that point. **Clear lane** restores the stage target for this parameter. Use **Edit phrase.mleko** to move or delete individual points. Knob edits update the text and applying valid text updates the desk.
5. Use the lower graph for independent EQ, dynamics and width wet percentages. Zero bypasses that effect. Listen again after edits. The cue is prepared on demand. Writing is point-based and does not capture continuous live gestures.
6. Audition **Dry mix**, **Corrected** and **Reference** for at least 350 ms each for every included phrase. Changing a phrase resets its review. Changing a shared target resets all reviews. Approve or discard. Recall and revoke an approved stage to replace it. Preview the master before exporting the 24-bit WAV.
7. Select a task in the agent network to read its output. Citation buttons recall findings and proposed corrections. The operator controls approval and export.

## Example phrase

```mleko
phrase 2 {
  eq { at 0 wet 80 at 100 wet 80 }
  dynamics { at 0 wet 80 at 100 wet 80 }
  width { at 0 wet 80 at 100 wet 80 }
  hz { at 0 value 800 at 100 value 2200 }
  gain { at 0 value -2 at 72 value 1.5 at 100 value -2 }
  threshold { at 0 value -18 at 100 value -14 }
  ratio { at 0 value 2 at 100 value 1.25 }
  spread { at 0 value 110 at 100 value 100 }
}
```

Paste into the matching phrase editor. The separate Studio.mleko file sets session policy. Keep the three wet lanes first. Each optional physical lane follows in the order shown. Times increase from 0 to 100 in integer percentages of phrase duration. Values interpolate with smoothstep. Blood/WASM compiles the blocks. Browser DSP evaluates the curves per sample for both cue and master.

The supplied policy permits 12 points per lane, 40–16000 Hz below Nyquist, ±4 dB bell gain, −48 to −6 dBFS threshold, 1–3 compression ratio and 75–125% stereo width. A spread of 100 preserves the side signal. Boundaries taper over 250 ms, shortened for short phrases.

The spectrum compares prepared cue buffers before monitor gain. It averages stereo power separately across channels using up to twelve 4096-sample Hann windows. It shows a cue summary, so a short transient may be absent. The waveforms show peak envelopes.
