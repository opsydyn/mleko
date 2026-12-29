# Phase 3.22 · Combine versions

Open the 3.22 Chain player and choose **Open → Pick.history.json**. In **Plans**, select **SoftLanding → A/B Review → Listen**. Switch to B after the full phrase on A. Stop and choose **Later** to leave the proposal open. Choose **Older** to audition **GhostLift**.

| Pending idea | Notes | Automation over bars 81–84 |
| --- | --- | --- |
| SoftLanding | Slingshot | Ghost cutoff, resonance, decay and accent. Env mod stays on the original. |
| GhostLift | Ghost | All five Rattler lanes. Listen for the opening filter behind the sparse pickup. |

Both ideas are scripted MCP examples based on Jam 01. No model was dispatched. The new player reads earlier journals. Use 3.22 or later for histories containing picks.

## Astra 6.3

Use the updated local jam skill and server. Inspect each source at the target bars with jam_context. Send a plan like this inside jam_rehearse using the latest head and tip. Substitute actual checkpoint names or full IDs from the same journal.

```json
{"operation_id":"SoftLanding","note":"Slingshot slides with Ghost dials, bars 82–83.","notes":"SlingshotCheckpoint","automation":"GhostCheckpoint","lanes":[true,true,false,true,true]}
```

Submit the rehearsed plan in jam_submit. Save the returned history for human review. Both sources must already be in the same history. The destination keeps its tempo, swing, waveform and all unselected downbeat settings.

## Reproduce

Build with cargo build --release --locked. Run python3 tools/pick-demo.py NEW_DIRECTORY Jam-01.history.json with the Phase 3.20 fixture. The script checks repeat submission, unchanged source history and matching rehearsal measurements. Run cargo test --release --locked --test song_review --test mcp for the Rust checks.
