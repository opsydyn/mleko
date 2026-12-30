# Synapse Judgement

Compare the sound of competing [Countertake](../countertake/README.md) performances with a reference. Each row comes from a full stereo render. You can keep the dry mix, audition any proposal, edit a copy and decide what reaches the master bus.

## Run the standalone desk

Use Node 24 and Chromium. From the extracted kit directory run

```sh
node synapse/judgement/server.mjs synapse/correction/rules.mjs
```

Open the private loopback URL printed in the terminal and choose **Open Judgement**. The default port is 8787. Keep the link private and stop the server with Ctrl+C. The supplied rules run locally. Only load trusted agent configuration modules.

In a checkout, work in `apps/conductor`. Run `npm run setup` if needed, then `npm run synapse:build` and `npm run synapse:judgement`. The checked-in WASM was built with Blood 0.0.19. To rebuild the engine with the compiler on PATH, run `npm run synapse:engine` before building the UI.

## Try the included diagnostic signals

Start at low volume. The example uses short pulses at different sample rates and a reference with reordered sections. For the same results, use an empty take directory or select only the example takes in order.

1. Choose **Judgement-Mix.wav** and **Judgement-Reference.wav** from `examples`, then **Approve & compare**.
2. In **Session / Full track**, import **Judgement-A.mleko**, choose **Save copy**, then repeat for B and C. You can also record your own passes with the five hardware controls.
3. Select the three sources and choose **Suggest lanes**. Adjust any source, join or boundary. The stars show the original Countertake estimates for individual controls.
4. Choose **Render & judge**. This authorizes one local batch. The first candidate uses the current lanes. Other agents try different combinations and a complete performance when available. The table ranks these renders and includes the original mix as a baseline.
5. Select a proposal and a passage. Switch between **Mix**, **Render** and **Ref** on one looping clock. **Match level** only attenuates the louder cues during monitoring. The render and measurements are unchanged. **Stop** ends the loop.
6. **↓ Report** exports the measurements, active weights and ranking as JSON. **↓ .mleko** downloads the selected sample-frame automation. Neither action approves a performance.
7. To reproduce the included **Judgement-Master.mleko**, select **Soft compression**, choose **Use lanes** and then **Save master take**. This illustrates an editable alternative, even if the original scored higher. **Undo** in the lane editor restores the previous selections before saving. A single-source proposal instead offers **Try pass** for editing a copy.
8. Use **Play** to review the saved performance before choosing **Approve for master**. To match the judged samples exactly, render with only that Session stage enabled and the same score. Additional corrections on the master bus change the output. WAV export follows the mastering policy.

## Set priorities in the score

Open **Edit score** on the team screen. Inside the autonomy block, after precision and before the agent permissions, Judgement accepts

```mleko
judgement {
  renders 5
  spectrum 30
  dynamics 20
  stereo 20
  loudness 15
  transitions 15
  approval human
}
```

Blood checks the render limit of 2–12 and five whole-number percentages totalling 100. Approval is always human. The unprocessed baseline is free. An approved comparison consumes one Laboratory run and each approved render batch consumes one more, even if cancelled after authorization. The local server checks the active score, revision, remaining allowance and render count. Personal listening priorities can be changed between batches. Changing the analysis settings requires comparing the files again.

The existing correction ranges, section wet ceilings, reference permissions, experiment permissions and mastering headroom all apply. Proposal generation and evaluation run locally. The server receives the policy and batch count for authorization. Judgement does not send audio, filenames, gestures or its report to a model. The existing option to share a reviewed Reference report is separate.

## Read the evidence

The local agents create distinct source-backed automation from the selected takes. They consider continuity, gentler EQ or compression, stereo movement, whole passages and full passes. Duplicate effective control states are skipped. Blood/WASM compiles each Session score. The host renders one at a time with the mastering DSP, checks intersample peaks, applies only the downward trim needed for the ceiling and rounds to 24-bit PCM. The dry mix and reference are measured as supplied.

The Blood/WASM analysis kernels measure the same paired passages for every candidate. The desk labels timing fallback when there is no reliable phrase match. Only windows audible on both original inputs enter the comparison. Passage differences are weighted by mix duration. Both tracks need at least one measurable 400 ms loudness window.

| Reading | Meaning |
| --- | --- |
| Bands | Half the sum of absolute changes in bass, mid and treble energy shares, in percentage points |
| Crest | Absolute crest factor difference in dB |
| Side and Corr | Side energy difference in percentage points and absolute difference in left/right correlation |
| Level | Absolute difference in gated, full-track integrated loudness in LU |
| Step | Largest additional isolated sample step at a cut, section boundary or automation event, as a percentage of full scale |
| Peak | Estimated true peak of the result in dBTP. The inspector also shows the raw peak, pre-trim full-scale frames and applied trim |

Each reference gap contributes a loss of `1 − exp(−gap / scale)`. Scales are 20 percentage points for spectral and side energy, 6 dB for crest, 0.5 for correlation and 6 LU for loudness. Stereo averages the side and correlation losses, using side alone if correlation is undefined. The transition check looks within two samples of each event. It discounts existing dry steps and local signal slope. A new step of 10% of full scale reaches the maximum transition penalty.

Blood/WASM subtracts the weighted losses from 100 and rounds to hundredths. Scores indicate closeness under this policy. They cannot establish artistic quality or prove a click is audible. If the best result only ties the original, the desk reports no improvement. No automatic approval or source replacement occurs.

## Limits and verification

The supplied score permits 600 seconds and 128 MB per file. The source pool accepts 2–12 complete takes. Each score allows up to one million moves. The alternatives together may hold up to two million moves, so dense or duplicate performances can yield fewer rows than requested. At least two distinct alternatives are required.

The browser holds both decoded originals in memory and processes one full render at a time. It retains up to 48 MiB of copied render excerpts for audition, up to eight seconds each. Long sessions sample windows across the track, including the eligible window nearest the full-track playhead. Position the playhead before rendering to focus a particular region. The ranking always uses the full render. Audio hardware, long-file memory pressure and musical preferences need separate real-world testing.

Saved masters keep their source choices in the local take library. Portable Session scores are independent of archive IDs. Keep your original audio to reopen a project. The directory defaults to `~/.mleko/synapse-session` and can be overridden by `SYNAPSE_JUDGEMENT_DIR`, then the Countertake, Comp or Session directory settings.

In a built checkout, `npm run synapse:judgement:test` runs the compiler, scoring, DSP, proposal, authorization and Chromium checks. The browser test needs Python with Playwright and Chromium on PATH.
