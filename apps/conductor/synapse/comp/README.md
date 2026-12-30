# Synapse Comp

Combine passages from two or more performances of the same mix. The exported master is a standalone, editable Session score with sample-frame automation for frequency, gain, compressor threshold and ratio, and stereo width.

## Run locally

Use Node 24 and Chromium. From the extracted kit directory run

```sh
node synapse/comp/server.mjs synapse/correction/rules.mjs
```

In the source checkout, first run `npm run synapse:build` inside `apps/conductor`. Open the private loopback link printed in the terminal. Keep the token private. Comp uses port 8785 by default. Stop with Ctrl+C. Only load trusted agent configuration modules.

## Reproduce the example

The kit includes two synthetic diagnostic signals in the examples folder. Start with a low listening level.

1. Open Comp. Select **Comp-Mix.wav** and **Comp-Reference.wav** and approve comparison.
2. In the full-track desk, **Import** Comp-A.mleko and choose **Save copy**. Repeat for Comp-B.mleko.
3. Check both source takes and choose **Suggest comp**. The expected selections are A for the intro, B for the breakdown and A for the verse.
4. Use **Source** to hear the selected passage in isolation. **Join** previews the switch with up to one second of lead-in and two seconds after the cut. **Preview comp** plays the entire proposed sequence. Stop any audition with the full-track Stop control.
5. Change the incoming ramp for the second passage to 80 ms and choose **Save master take**. The supplied Comp-Master.mleko is the result of this test. The original performances remain in the selector.

## Work with your performances

Record at least two passes in the full-track desk or import matching Session performance files and save a copy of each. The default library also finds previous Session recordings when you load the identical mix and reference. Select 2–12 completed takes. A previously saved comp can itself be a source.

Use **Hold tails** to allow an early stop to carry its last settings through the rest of the mix. Otherwise a take is eligible only through its recorded end. To include an interrupted take, first recover it from the Session selector and finish a new take with Punch in.

The local agents consider movement, timing against detected beats, and how control changes relate to measured spectral, crest and stereo gaps. They penalize repeated reversals and held tails. A sequence optimizer weighs the value of each passage against the cost of switching. Scores out of 100 are heuristic preferences. Listen before deciding, especially when the performance intentionally departs from the reference. Audio stays in the browser. Comp selection requires no provider calls.

A star indicates the agent pick. Change the take in any passage or type a ramp length of 0–250 ms. The ramp moves from the outgoing control settings toward the incoming automation, using smoothstep and logarithmic frequency interpolation. Zero is a hard switch. The ramp is limited to the incoming passage. A repeated take continues uninterrupted. These transitions affect control values on the shared audio.

Click the colour strip to find a passage. Position the full-track playhead and choose **Split at cursor** for a finer boundary. **Reset picks** uses the agent choices for the current boundaries. **Suggest comp** starts again from detected boundaries. If a single take leads throughout, choose an alternate for at least one passage to create a combined master.

## Protect and export

**Save master take** writes a new archive entry with its own event stream and the selection map. All takes in its source pool are protected against deletion while the comp exists. Reload the comp from the full-track selector to recover choices and ramps. Saving a revised plan creates another master.

Edit the new take using the knobs or **Edit performance.mleko**. Save a copy to keep those edits. Direct event edits belong to that version. Rebuilding the comp uses its source performances. Download the .mleko for a portable flattened score, independent of source IDs or archive access. The passage map stays in the local library.

Review the saved performance with **Play**, then **Approve for master** to add it to the mastering chain. Render and check levels before exporting stereo 24-bit WAV. Previewing a proposal never approves it.

Comp shares the Session take library at `~/.mleko/synapse-session/takes.sqlite` unless SYNAPSE_SESSION_DIR or SYNAPSE_COMP_DIR is set. SYNAPSE_COMP_DIR takes precedence and also isolates the Comp knowledge store. The archive holds automation and selection data. Keep your audio files for reopening. The default score permits 600 seconds and 128 MB per input. Maximums are 2,048 passages and one million output events. Shorten transitions if a dense take exceeds the event budget.

See the [Session guide](../session/README.md) for details on the score grammar, recording and recovery.
