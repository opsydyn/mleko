# Phase 3.17 · Song history

A checkpoint lets you keep the exact version you heard. Stage an agent proposal, compare it in Chain Studio, and record a decision in the local Rust CLI. Later you can restore the original or export either side. Each change survives closing the program. No audio device, model, DAW or account is required.

The CLI owns the history directory. This guide describes the original file workflow. [Phase 3.18](phase-3-18.md) adds **Save History** to Chain Studio. To move decisions between the browser and CLI while preserving IDs, exchange a complete history bundle. An ordinary score or project file only carries a snapshot.

## Start a song

Build in the ACID PAL directory containing Cargo.toml. Use a recent stable Rust toolchain. The `session` feature includes the saved-take validator and requires no hardware backend. The default CLI supports scores, pattern journals and Chain documents without recordings. It refuses to open a history with takes until built with `session`.

```sh
cargo build --release --locked --features session
pal=target/release/acid-pal
mkdir -p renders
song=renders/harmonica-history
"$pal" history "$song" init compositions/ap-001/the-harmonica.json
"$pal" history "$song" status
```

Choose an unused directory for `init`. Copy the whole directory for backup. If using the bundled example, set `song` to its existing `song` directory and start with `status`.

The CLI emits JSON. `head` identifies the playing version. `last_record` includes subsequent decisions and labels. Keep the **full** head from the state you inspected for every write. The shell examples use `jq` to read the values. You can also copy the strings from the JSON.

## Keep the original and audition a change

For a fresh project, make a checkpoint and request a proposal through the existing local MCP client. The example moves Signals ahead of Mirage and shapes the filter and accent. The comparison covers bars 81–120 of a 192-bar song.

```sh
base=$("$pal" history "$song" status | jq -r .head)
"$pal" history "$song" checkpoint original --actor producer --id mark-01 --expect "$base"
python3 tools/mcp_arrange.py compositions/ap-001/the-harmonica.json renders/signals.review.json \
  --actor director --operation-id mirage --first 81 --later --seed 142 --contour retreat \
  --note 'Bring Signals forward. Let Mirage close down before Pursuit enters.'
"$pal" history "$song" stage renders/signals.review.json --actor producer --id stage-01 --expect "$base"
"$pal" history "$song" status
```

Staging leaves the playing score untouched. Inspect the proposal and select its ID. The following example assumes exactly one pending proposal. In a project with several, choose the intended full ID from `status`.

```sh
base=$("$pal" history "$song" status | jq -r .head)
proposal=$("$pal" history "$song" status | jq -er '[.proposals[] | select(.state == "pending")] | if length == 1 then .[0].proposal else error("choose one proposal") end')
"$pal" history "$song" export renders/before.json --at "$base"
"$pal" history "$song" export renders/compare.review.json --review "$proposal"
"$pal" history "$song" export renders/after.json --candidate "$proposal"
```

In [Chain Studio](phase-3-parity.md), open `before.json` or select **AP-001** for this example. In the expanded Sections panel choose **Review**, load `compare.review.json`, press **Listen**, switch between A and B, then stop. Compare the transition into Pursuit. The standalone `after.json` is useful for a full offline render. The staged review retains the agent, recipe, seed, original score and candidate fingerprint.

### Record one decision

If keeping the reviewed version, explicitly run the following command using the head and proposal ID you auditioned.

```sh
"$pal" history "$song" accept "$proposal" --actor producer --id take-01 --expect "$base"
```

To decline it, use `reject` in place of `accept`. Rejection leaves the music unchanged. The decision remains in the log. Agent tools cannot decide, modify this history or unlock a song. The CLI trusts the local operator. It cannot certify who listened.

### Return to an earlier version

After acceptance, inspect the new head. The accepted version stays available after the restore.

```sh
"$pal" history "$song" log
accepted=$("$pal" history "$song" status | jq -r .head)
"$pal" history "$song" restore original --actor producer --id return-01 --expect "$accepted"
"$pal" history "$song" export renders/accepted.json --at "$accepted"
"$pal" history "$song" export renders/restored.json
```

A restore appends a fresh identity and recovers the exact original score revision. An undecided proposal from the old head is now stale even if the music matches. Stage a fresh review against the new head before accepting it. A stale proposal can still be auditioned or rejected.

## Edit, record and recover

- **Human edits** use `history PROJECT edit EDIT.json` with the same write flags. Supply one [typed Chain Studio edit](../src/score/edit.rs). For example, `{"op":"automate","first":81,"last":96,"target":[1250,0.87,null,null,0.8],"curve":"smooth"}` writes cutoff, resonance and accent. The CLI checks the full expected version and Rust checks every edited bar. Approval always goes through a staged proposal.
- **Recordings** can be imported with `init PROJECT_FILE` or attached with `capture PROJECT_FILE` and the write flags. Use **Save Project** in Chain Studio. Capture requires the exact current score and creates a new version carrying the complete session. Use `export OUTPUT --chain --at NAME` to recover that version including the take pair, held knobs, selected side, phrase and any pending review. A later score edit creates a score-only version. Earlier recordings stay with their source version. Importing a pending review does not record an approval. Stage its review file to decide it in history.
- **Pattern projects** use `init LEGACY_DIRECTORY --branch NAME`. The branch defaults to main. Rust replays the old journal and starts the song at that branch. `export NEW_DIRECTORY --branches` recovers the original base and all numbered records byte for byte. It excludes unrelated files, server state and later song changes.
- **Retries** must reuse the same actor, operation ID, original head and typed arguments. The receipt returns the original change ID, `retry: true` and the current head. Reusing an ID with changed arguments fails. For a concurrent edit, inspect the new head and re-evaluate the change. Never blindly replace the old expected version.
- **Names** use letters A–Z, a–z, digits, underscores and hyphens. Checkpoints take 1–63 characters, actor and operation IDs 1–64. Exports require a new path outside the history directory.

## Verify

```sh
cargo test --release --locked --features session --test history --test history_cli
cargo build --release --locked --features session
python3 tools/verify_history.py renders/history-check
npm --prefix player run chain
npm --prefix player run test:history
```

Use a fresh output directory for the Python check. It uses real MCP stdio, preserves an unapproved demo and simulates acceptance on a disposable copy. Reopening, restoring and retrying an earlier decision must leave the score, 48 kHz mono 24-bit WAV and MIDI byte-identical to the original. The Rust suite also compares scheduled events, conflicting writes, duplicate IDs, corrupted records and divergent revision 67 edits. The Node tests require the [player dependencies](phase-3-parity.md#reproduce-the-checks). They compare the native CLI with the Rust WebAssembly editor and restore a real punch pair.

The [storage decision](adr/0041-song-history.md) covers hard links, replay, backups and local trust. These are offline checks. The zero-xrun target at an actual period of 512 frames or less, listening approval and physical hardware validation remain open. No Mac changes are included.

### Recorded checks

At `4a1630e` on Linux, Rust 1.101.0 passed 170 release tests with all features. The 12 private JACK tests were skipped. The default CLI passed 17 targeted tests. The final history and Clippy checks also passed with a fixed v1 project and checkpoint fingerprint. Node passed 19 Chain, 16 player, 6 native renderer, 10 parity and 2 history tests. Headless Chromium matched 42 keys, 16 playhead positions, 5 dial endpoints and holds, and 1,776 arrangement button states. The two Rust editors produced identical 40,463-byte scores. Five Pressure ZIPs matched Phase 3.16 byte for byte.

For the 192-bar *Harmonica* check, the staged Signals proposal remained pending on the delivery copy. The disposable acceptance, restore and retry produced the following exact matches. The WAV and MIDI also matched the Phase 3.15 exports.

| Original and restored file | Bytes | SHA-256 |
| --- | ---: | --- |
| Canonical score with final LF | 63,309 | `06a8170af79c1286214c6824903ae3c6b3a12da19c3982fba8093b8c921a732a` |
| Channel 1 MIDI | 17,327 | `66d4e2238ac12996e3f71d1b39daa815e44c4eadffad3fb76ef7fb4e0f19d012` |
| Evolution WAV, 15,576,338 frames | 46,729,082 | `82e42de8837471877974d0d222bd43d867a9fa718db7c11369c418b226e25039` |
