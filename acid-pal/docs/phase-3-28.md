# Phase 3.28 · Musical memory across sessions

Astra can look for returning motifs, inspect previously accepted arrangements and compare a rehearsal against earlier decisions. This is a local Rust feature. It works across sessions that open the same song history or its descendants. No model training or shared preference database is involved.

## Start with a song

Open Chain-3.26.html and load Afterglow.history.json. Both Afterglow proposals remain pending. The example contains no producer votes to learn from. After listening and making your own choices, use **Save History**. Opening just an exported score starts without the earlier decisions.

For Linux x86-64, run the session helper from the extracted package root, supplying your saved history and a new folder name.

```sh
python3 Source/acid-pal/tools/astra-session.py JamLab MySong.history.json --pal Linux-x86_64/acid-pal
```

The helper creates a project-local MCP configuration and installs the updated jam skill in the new workspace. It prints a suggested launch command. Model access depends on your client. For a source build, run `cargo build --release --locked --features arrangement` inside Source/acid-pal.

Try this brief with the updated skill.

> Find a hook we kept in an earlier session. Bring it back in a different register, keep its slides and leave room for the original answer. Check previous rejections before sending two pending variations. Tell me which decisions informed them.

## Read the evidence

- Call `jam_context` with `{"first":14,"last":15,"memory":true}`. For one reviewer, add their exact local actor label as `reviewer`. Set `performance` to true as well to inspect a session or promoted recording.
- The recent view still covers the latest 16 explicit song decisions for the selected reviewer. The new `memory.repertoire` scans all explicit song decisions. It reports up to six motifs drawn from accepted changes, four accepted arrangements and four recent rejected decisions. Use `jam_history` to page through older events.
- Each motif points to a source proposal and bar. Inspect it with `jam_context` using the proposal ID as `at`. The current locations include transpositions. The selected range takes priority among up to eight displayed locations. The occurrence count includes all matches. One decision counts once per motif, regardless of how many bars changed.
- A match preserves all 16 cells, pitch intervals, gates, accents, slides, ties and rests. A single attack is too little to identify a hook. Counts describe decisions on whole proposals. No vote can tell us which detail swayed the listener.
- For an informed `jam_rehearse`, add `memory: true` and optionally `reviewer` beside the plan and pins. The plan's `prior_results` contains up to eight matching decisions, newest first. Identical changed bars in a different position still match. Different notes, articulation, downbeat dial points or gaps between changes break the match. This compares written bars. Tempo, continuous gestures and surrounding musical context can still affect the sound.
- The repeat check is advisory. The Astra instructions call for another variation after a rejection unless the producer wants a reprise. The human can reconsider an idea. A fresh take omits memory, reviewer and citations. Submissions still require human approval.

Long-term citations use the existing `inspired_by` field. The server verifies that the earlier proposal affected the same passage, introduced a matching motif or used the same sequence of scene roles. The rehearsal returns the basis and evidence. A restored version retains earlier decisions.

## Verification

Run the following inside a built source tree with the example history available.

```sh
cargo test --release --locked --features arrangement --test song_review --test mcp --test history --test allocations --test arrangement
python3 tools/check-astra-session.py Afterglow.history.json --performance --codex
```

The tests use disposable review decisions. The session check reads local configuration and exercises the four MCP tools' discovery and context without dispatching a model. The player and listening examples are unchanged from the previous release.
