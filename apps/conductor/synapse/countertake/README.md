# Synapse Countertake

Build one editable performance from several passes of the same mix. Keep a frequency sweep from the first pass, compression from a second and stereo movement from a third, even within one phrase. Each of the five controls has its own source and transition time.

## Run locally

Use Node 24 and Chromium. From the extracted kit directory run

```sh
node synapse/countertake/server.mjs synapse/correction/rules.mjs
```

Open the private loopback link printed in the terminal and choose **Open Countertake**. The default port is 8786. Keep the token private and stop with Ctrl+C. In the repository run `npm run synapse:build` first from `apps/conductor`. Only use trusted agent configuration modules.

## Hear the example

Start at low volume. The two WAV files in the kit are synthetic diagnostic pulses. This walkthrough assumes an empty take library.

1. Load **Countertake-Mix.wav** and **Countertake-Reference.wav** from `examples`. Choose **Approve & compare**.
2. In **Session / Full track**, import **Countertake-A.mleko** and choose **Save copy**. Repeat with B and C in that order.
3. Select the three takes and choose **Suggest lanes**. The opening and closing passages use A for frequency and bell gain, B for threshold and ratio, and C for stereo width. In the middle passage only width switches to A.
4. Play **All** on a passage. Use **EQ**, **Dynamics** and **Width** to hear each processor separately on the same audio. **Join** plays up to one second before a change and two seconds into the new passage. **Preview all** plays the combined proposal. **Stop** returns to the loaded performance.
5. To reproduce **Countertake-Master.mleko**, set only the middle frequency to C. Set its incoming transition to 35 ms and that passage’s width transition to 80 ms. Choose **Save master take**. This leaves the bell at 1 kHz in the middle while retaining A’s gain gesture.
6. Open **Edit performance.mleko** to inspect or change the master. **Play** it for review and use **Approve for master** when ready to render and export 24-bit stereo WAV. Previewing a proposed combination leaves the loaded score and approval unchanged.

## Choose and refine

Record passes with the [Session desk](../session/README.md) or import Session scores with the same mix length and sample rate. Select 2–12 completed takes from this comparison. **Hold tails** lets a short performance continue at its final settings. Otherwise it is available only through its recorded end. Changing the source pool or selecting **Suggest lanes** starts a fresh proposal.

The local agents estimate musical fit from measured phrase features and automation. They weigh beat timing, sustained movement, reversals, remaining coverage, section wet limits and differences in spectral balance, crest and stereo width. They evaluate frequency with gain, threshold with ratio and width independently. A sequence search also penalizes abrupt changes across passages. No provider call or audio upload is needed.

A star marks the original recommendation. The scores out of 100 update for the current partner setting when you override a paired control. They estimate local fit before transitions. They do not predict listener preference or measure the rendered result. A lower score can win when it makes a smoother sequence. Hover over a row or focus it for the reason.

- Click a passage in the five-band overview or page through the cards. The rows show frequency, bell gain, threshold, ratio and width from top to bottom.
- Override any source. Set each incoming transition between 0 and 250 whole milliseconds. Zero switches immediately. Only controls changing source get a ramp. Transitions follow incoming moves, use logarithmic frequency interpolation and end within the passage. The audio itself stays on one mix clock.
- Position the full-track cursor and choose **Split at cursor** to refine the boundaries. **Undo** reverses the most recent lane edit, split or reset. **Reset picks** restores the agent choices for the current boundaries.
- A combination needs at least two distinct sources across the five controls. A single passage is enough. You can also open a saved Comp selection and revise its five lanes independently.

## Save, recover and share

**Save master take** creates a new performance. The archive stores the selected sources, boundaries, hold setting and individual transitions alongside the flattened score. It protects every selected original from deletion while a master references it. Load the master with the same mix and reference to restore its choices. Saving a revision creates a separate master.

The downloaded `.mleko` is a portable Session score containing absolute sample frames and all five control lanes. Blood/WASM compiles and checks it against the current limits. No local IDs or audio are embedded. The source map stays in the local archive. Use **Save copy** for direct score or knob edits. Rebuilding from the lane selectors uses the original performances.

The default archive is `~/.mleko/synapse-session/takes.sqlite`. To choose another directory set `SYNAPSE_COUNTERTAKE_DIR`, or reuse `SYNAPSE_COMP_DIR` or `SYNAPSE_SESSION_DIR` in that order of precedence. Keep the original audio files for reopening. The supplied policy allows 600 seconds and 128 MB per input. The editor supports 2,048 passages and one million output moves. Shorten transitions if the result exceeds the move budget.

In a built checkout, `npm run synapse:countertake:test` exercises the local agents, splicing, archive and browser workflow. The browser test requires Python with Playwright and Chromium on PATH.
