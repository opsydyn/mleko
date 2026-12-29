# Phase 3.23 · Musical preference memory

Use a saved history containing producer decisions with the updated jam server and [Astra skill](../integrations/astra-6.3/acid-pal-jam/SKILL.md). The existing Effect Knobs player can display the new listening cues.

Example producer brief

> Revisit bars 81–84. Check which versions I kept. Give me one answer that follows those choices and one surprise. Explain each in a sentence and leave both pending.

For a clean start ask for a fresh take. To remove earlier votes from the working copy entirely, export the current score and start a new history. Keep the original journal for recovery.

## MCP contract

Call jam_context with `{"first":81,"last":84,"memory":true}`. An optional reviewer string selects one exact actor label. Labels are local journal metadata. The server does not authenticate people. The response has examples and separate counts for accepted and rejected proposals. The latest sixteen song votes are considered before checking overlap. Empty evidence means there is no basis for a prediction.

Each direction compares summed values for the passage. Attacks, accented notes and slides are counts. Total gate sums note gate settings in twelfths. Matched pitch compares MIDI notes only where both versions have an attack. Knob directions use downbeat values with normalized controls rounded to thousandths. A changed bar may have zero net direction.

Add `inspired_by` to either kind of plan with an example’s full decision ID. Explain the idea in a note of up to 100 characters. Use the same plan and current head and tip for rehearsal and submission. The reply includes inspiration and new_changes. The cue in Effect Knobs includes the outcome, journal number and first eight ID characters. An example marked rejected explains an earlier choice. The new proposal remains pending.

## Checks

Run `cargo test --release --locked --test mcp --test song_review` and `python3 tools/check-astra-session.py PATH_TO_HISTORY`. The fixtures simulate decisions in disposable projects. They do not represent the producer’s musical taste.
