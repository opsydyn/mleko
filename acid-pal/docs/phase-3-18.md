# Phase 3.18 · Review and restore in Chain Studio

This walkthrough describes the 3.18 handoff. The [3.19 example](phase-3-19.md) adds five pending plans. Select the oldest entry, `mirage`, in **History → Plans** to hear the earlier comparison.

## Hear the pending proposal

1. Open the downloaded **ACID-PAL-Chain.html** in a browser. Choose **AP-001**, then **History**. The built-in copy of *The Harmonica* starts with the checkpoint `original` and one pending arrangement proposal. Opening the included **The-Harmonica.history.json** instead preserves the existing CLI project IDs.
2. Select **Plans**. The director proposes exchanging *Mirage* and *Signals* on bars 81–120 of the 192-bar score. The display shows the before and after order, the seed and the five affected automation lanes.
3. Choose **A/B Review → Listen**. Both sides start on one musical clock. Switch between **A · Score** and **B · Plan** to hear the change without restarting the passage. The first preparation can take a while. For a shorter test, **Plan 01** loads the eight-bar Pressure Sections comparison as a separate example.
4. Stop the loop. **Later** keeps the plan pending. **Reject** records a decision and keeps the current score. **Accept** commits the exact candidate once both sides have played in this review. A reload clears listening credit. A fresh listen remains necessary even if an earlier audition is recorded.
5. Choose **Save History**. Reopen this file with **Open**. A previously accepted, rejected or stale plan can be compared against its original score at any time. **Close** returns to the current song.

Only the person at the controls decides. The example ships pending. MCP can supply a typed review file through **Load Plan**. It cannot start playback or approve the result. A review is bound to the exact song version. After an edit, even a restore of identical music leaves the earlier plan stale. Load a plan against the new head to make a new decision.

## Versions and recordings

Open **History → Versions**. The left column shows three entries around the selection. The arrows move one entry at a time. The display identifies the current version, named checkpoints, author, tempo, revision and any attached takes.

- To mark the **current** song, enter a unique name such as `Before-break` and press **Checkpoint**. Names can contain 1–63 letters, digits, hyphens or underscores. Selecting an older row only inspects it.
- To return to an earlier version, select it, press **Restore**, then confirm with the same button. Restore creates another version. The original, later edits, decisions and linked recordings stay available. A changed selection cancels confirmation. If the current take or punch pair needs saving, the studio captures it before restoring.
- To compare a plan while a recording is loaded, checkpoint the takes first and clear them from the deck. Use **Versions** to return to the recording later. A plan compares the two scores.
- Ordinary score edits, Undo and Redo also add versions. A new score edit leaves prior recordings on their own version.

## What to save

| Control | Contents |
| --- | --- |
| Save Score | The current editable score |
| Save Project | The current Chain session with any loaded takes, clipboard, controls and range |
| Save History | The verified journal with all versions, checkpoints, review packets, decisions, captured takes and audition references |
| Recover | Latest valid local session and history, falling back one generation after a damaged save |

Use **Save History** for the version timeline. Keep **Save Project** too if you need an exact snapshot of an unsaved cursor, clipboard or control state. A history file references both mono playback buffers by SHA-256 and holds the material to render them again. It contains no rendered WAVs. The display shows abbreviated IDs. Hover over the render reference for the full settings and fingerprints, or inspect them with the CLI.

If another tab saves first, the older tab cannot overwrite it. Save History from each tab to a separate file before deciding which to continue. Denied browser storage leaves file export available. The limit is 2,048 changes or 64 MiB per portable history and 24 MiB per captured project. Keep the existing file before starting a fresh history from a saved project.

## CLI handoff

Build from the directory containing Cargo.toml. The `session` feature validates saved takes without a hardware audio backend. Use a fresh directory for import and a new filename for export.

```sh
cargo build --release --locked --features session
target/release/acid-pal history review-copy import The-Harmonica.history.json
target/release/acid-pal history review-copy status
target/release/acid-pal history review-copy export returned.history.json --bundle
cmp The-Harmonica.history.json returned.history.json
```

Open the returned file in Chain Studio. To preserve your changes, download a new history and import it to a new directory. Export an existing [Phase 3.17 project](phase-3-history.md) with the same `export FILE --bundle` command. The CLI and standalone browser exchange files. Each copy advances independently. Automatic merging is outside this milestone.

## Verify

Use the [Effect Knobs setup](phase-3-parity.md#reproduce-the-checks). Keep `ACID_PAL_DIST` consistent if set. The test scripts use disposable directories. Chromium serves the built HTML from an intercepted local route with no external requests.

```sh
cargo test --release --locked --features session --test history --test history_cli
cargo build --release --locked --features session
npm --prefix player run check:parity
npm --prefix player run test:history
npm --prefix player run test:history:browser
npm --prefix player run test:chain
python3 player/check_chain_storage.py
python3 player/check_chain_sections.py
```

The long comparison covers 3,245,070 mono frames per side at 48 kHz. The worker applies 96-frame edge tapers. A/B switching uses an 8 ms crossfade. The Pressure test plays both sides, reloads, rechecks the fingerprints, records a test decision on a temporary copy and reopens it through the CLI. The parity suite compares the web command functions with the bundled headless native Effect Knobs adapter.

The native window and Mac device tests remain deferred. Offline rendering and muted Chromium playback cannot establish xrun-free hardware performance or verify TB-303 calibration. See [the decision record](adr/0042-portable-review.md) and [remaining roadmap](roadmap-review.md).

## Linux verification

- The all-feature Rust suite passed 173 tests. Twelve device tests require a dedicated JACK graph and were skipped. Rust formatting and strict Clippy checks for native and WebAssembly targets passed.
- The JavaScript suites passed 57 tests across Chain Studio, variations, native input, shared commands and the file handoff. Chromium compared 1,792 button states across 16 arrangement actions. Independent Rust editors produced the same 40,463-byte score.
- Browser checks covered 390, 780 and 1,180 pixel layouts, recovery after reload, stale tabs, storage denial, both review outcomes and restoring a punch pair. Full DAW and Live exports each matched all 1,920,000 signed 24-bit master samples after summing the six stems.
- Five Pressure ZIPs matched the Phase 3.17 build byte for byte. Both AP-001 buffers matched independent SHA-256 calculations. The handoff file kept the original head, one checkpoint, one pending proposal and no decision.
