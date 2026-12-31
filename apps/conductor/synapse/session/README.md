# Synapse Session

Record live Effect Knobs across the full mix. Use one performance as a mastering stage alongside any approved phrase corrections.

## Start locally

Use Node 24 and Chromium. From the extracted kit directory run

```sh
node synapse/session/server.mjs synapse/correction/rules.mjs
```

In a source checkout run `npm run synapse:build` first from `apps/conductor`. Open the private loopback URL printed in the terminal. Keep the token private. Use Ctrl+C to stop. The default port is 8784. Only run trusted agent configuration modules.

## Make a take

1. Open Session, supply your mix and reference, and approve comparison. The supplied policy permits 600 seconds and 128 MB per input. The upper waveform follows the mix clock. The lower waveform spans the reference on its own time scale.
2. In **Session / Full track**, set initial controls at frame zero before the first recording. Set gain away from 0 dB to hear EQ frequency moves and ratio above 1 to hear changes in threshold. The five coloured lanes show frequency, gain, threshold, ratio and stereo width in that order.
3. **Record** begins a new performance at zero. Turn the knobs while listening. The last setting holds across phrases. The monitor plays the mix alone in stereo with reduced volume and short fades. The reference informs suggestions. Monitor band filters and cue level matching belong to the separate comparison desk.
4. **Stop** ends capture. Playback and export hold the last settings through the rest of the mix. **Punch in** copies moves strictly before the cursor into a new take and records from there. The earlier take remains in the selector. Starting another recording removes the previous Session approval from the master bus.
5. Click the graph or use the slider to seek. Use **Play** to review. Turning a dial while stopped inserts a move at the cursor. **Edit performance.mleko** supports direct changes. Apply the text to update the desk. **Save copy** keeps an edited version independently of the original recording.
6. **Ask agents** offers distinct local rule-based suggestions. Motion softens turns within a drag. Pulse moves gesture starts halfway toward nearby mix beats by at most 35 ms. Balance uses measured spectral, crest and stereo differences. Restraint reduces excursions when other ideas are sparse. **Try** loads an editable candidate. **Undo** reverts the last edit. **Restore** returns to the current original. No agent approves or exports a performance.
7. Review at least 350 ms of the current version before **Approve for master**. Use the master bus to reorder or bypass stages, render, check levels, audition and export stereo 24-bit WAV. The Session transport auditions this performance by itself. The master includes all enabled stages. Revoke to edit.

## Recovery and privacy

The recorder sends only a content fingerprint for the ordered file pair, control settings and frame events to the local archive. The audio and filenames stay in the browser. The optional team report is shared separately. The Session agents work offline.

Check **saved** beside the recorder for acknowledged events. While recording, pending moves are submitted every 250 ms. A crash can lose unacknowledged moves. After a restart use the new private link and compare the same two files again. Select an **Interrupted** take and press **Load** to recover the saved prefix. **Punch in** continues from the frame after the final saved movement. Closing the desk or hiding the tab interrupts capture. Save edits with **Save copy** before leaving.

Takes are stored in `~/.mleko/synapse-session/takes.sqlite` or under `SYNAPSE_SESSION_DIR`. The library supports up to 1,024 takes, one million events per take and 128 MiB of SQLite pages. If storage fills, download the current performance and remove old takes. Deleting a stored take is permanent. Approval and audio are not archived.

## Performance score

The separate Session.mleko file sets permissions and limits. The performance file stores absolute sample frames. For example, a 12-second mix at 48 kHz accepts

```mleko
session {
  rate 48000 frames 576000
  base { hz 1000 gain 0 threshold -18 ratio 1 spread 100 }
  at 24000 gain -1.25
  at 192000 ratio 1.5
  at 192000 threshold -16.5
  at 384000 spread 108
}
```

Import requires matching rate and length. A portable performance has no file fingerprint. Select the intended mix yourself when importing. The recorder uses the source-rate audio clock. Frames are integers in nondecreasing order, starting at zero and below the frame count. Same-frame moves keep source order. Controls allow two decimal places. EQ must be below Nyquist.

Blood/WASM parses the score in pages and the host enforces the active correction policy. The Session processor latches values at their frames, subject to the section wet ceilings. Live movements reach the audio worklet on block boundaries, so the sound during recording can differ slightly in timing from replay. Curve fades and the 12-point setting belong to the separate [Touch phrase editor](../touch/README.md). The Session format supports up to one hour and 192 kHz. Input decoding has its own 86.4 million frame limit per file and the active score can set lower limits.
