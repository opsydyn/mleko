# Synapse Laboratory

From the extracted kit root run `node synapse/laboratory/server.mjs` with Node 24. In a source checkout, run `npm run synapse:build` first from `apps/conductor`. Open the private terminal URL in Chromium. The loopback server listens on port 8773 by default. Keep the full URL private because its token grants operator access. Stop with Ctrl+C.

## Try a test without a provider

1. Open Discoveries. Save a conclusion such as “An 80 Hz sine retains at least 70% of its level in mono across a 0–120 degree sweep.”
2. Choose New note, select Experiment and select the conclusion. Click Insert stereo test with the body empty. Review the recipe and save the plan.
3. Choose Review test. Check the parameters and remaining budget. Cancel to spend nothing or select Approve and run. This performs one local calculation without playing audio.
4. Expand All readings. At 120° the mono RMS level is 50% of the stereo reference level. This fails the 70% requirement. Save challenge to add the readings to the evidence history, or discard the measurement. A pass or fail alone never casts a vote.
5. Select the conclusion to inspect its history. Under the default score a negative evidence balance holds recall. Repeating an identical recipe is allowed, but each conclusion can retain only one laboratory vote for that recipe. Forget the previous observation before replacing it.

Standalone plans can run without a linked conclusion. Their results can be inspected and discarded. Use a linked plan to save evidence.

## What is measured

The only executable format is one line of fixed grammar.

```text
stereo 80 Hz sweep 120 deg steps 9 minimum 70%
```

The server generates two equal-amplitude synthetic sine channels at 48 kHz. Each step uses 4,800 stereo frames and starts from the same left-channel phase. The right phase increases in equal increments from zero to the requested angle inclusive. The reported percentage is 100 times the RMS of (L + R) / 2 divided by the square root of the average channel power. The minimum of all readings, rounded to four decimal places in percent, must reach the chosen threshold.

Use integer frequencies from 20 to 20,000 Hz in multiples of 10, angles 1–180°, 2–41 steps and thresholds 1–100%. This is a deterministic synthetic check. It cannot establish how a recorded mix, loudspeakers or a room will behave.

## Policy and permissions

The [complete score](Laboratory.mleko) extends [Reasoning](../reasoning/README.md). Blood/WASM compiles the score. Local JavaScript enforces it and calculates the measurements.

```mleko
laboratory {
  stereo permit
  runs 8
  frames 96000
  approval human
}
```

- Set stereo to `off` to disable execution. The reasoning block must also allow `experiments propose`. Only human approval is accepted.
- Runs (1–100) count completed sweeps per server process across session clears. Restarting resets this counter. Frames (4,800–196,800) limit each sweep. At least 9,600 are needed for two steps. The default permits up to 20 steps.
- Accepting a proposed plan stores it. Running requires a separate confirmation of the exact saved recipe. Only one measurement can await review. Clearing the session, restarting or forgetting the plan discards pending measurements.
- Saved evidence contains the recipe, measurement version, readings and verdict. It stays local and survives plan deletion. Forgetting the conclusion removes its linked records. The library is plaintext SQLite in `~/.mleko/synapse-laboratory`. Use SYNAPSE_LABORATORY_DIR for a dedicated alternative directory.

## Agent proposals

The default team needs local Ollama with llama3.2. To use a different provider run `node synapse/laboratory/server.mjs agents.json` with [Relay provider settings](../relay/README.md) in Plan, Draft, Draft, Review and Final order. Provider charges can apply. The test runner itself makes no provider calls.

Follow the [Reasoning sharing steps](../reasoning/README.md) to attach a conclusion explicitly. Ask an eligible agent to propose a stereo test against that conclusion. For example, its public response might end with the following lines.

```text
Measure mono retention at 80 Hz.
DISCOVERY {"kind":"experiment","target":1,"title":"Stereo phase sweep","body":"stereo 80 Hz sweep 120 deg steps 9 minimum 70%","quote":"Measure mono retention at 80 Hz."}
```

The target is the one-based position in that task's attached references, or 0 for a standalone plan. The default local-only score does not send conclusions to agents. Agent responses cannot authorize execution, choose a verdict or inject executable code.

Run `npm run synapse:laboratory:test` in the source checkout for Node tests and a local Playwright rehearsal with Chromium.
