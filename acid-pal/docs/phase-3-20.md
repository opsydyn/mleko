# Phase 3.20 · A jam session for Astra 6.3

## Try it without a model

Open **ACID-PAL-Chain.html** in a desktop browser at a low monitoring level. Choose **Jam 01 → A/B Review → Listen**. The first side plays the original. Switch to **B · Plan** to hear the answer on the same clock. The loop covers bars 80–85 of *The Harmonica* at 142 BPM. Listen through all four bars of the idea, 81–84, on each side.

**Stop → Later** keeps the plan pending. Pick another name and compare again. **Accept** applies all the local note and knob changes in a single revision. Other ideas on the previous musical head become stale. **Reject** records a decision without changing the music. **Undo** restores the original score and keeps a record of what happened. **Save History** carries this record into another session.

| Matched reel start | Choice | Listen for |
| --- | --- | --- |
| 0.00 s | Original | The sustained low D and the two-note slide. |
| 10.14 s | Ghost | A quiet pickup near the end of bar 82, with a short accented reply at bar 84. |
| 20.28 s | Slingshot | The note on step 16 of bar 82 slides into a high D at 83. The answer falls away. |
| 30.42 s | Rattler | Short notes push against the longer motif. A late filter rise and a slide hand the line back to the original pattern. |

These are scripted original examples sent by a client named `jam-demo`. No provider generated them. The **Jam 01** button opens a fresh project with three pending plans. The **AP-001** button still opens the six earlier examples. To continue the original Phase 3.19 project with all nine plans and its existing IDs, use **Open** on the supplied **Jam-01.history.json**. Keep the actual outgoing history you used as the reference for a return.

## Prepare a Codex session

The profile targets `gpt-6.3-astra`. The [Opsydyn trial](https://github.com/opsydyn/extremely-hardcore/blob/9c6f1f42e00efb0f3cce0ed6454f9500f3938c5e/docs/dogfood/130-astra-6-3-guidance.md) reports this identifier in app-bundled Codex 0.177.1. It also reports a failed launch with a different client. Availability depends on your client and account. This project has no verified Astra hearing endpoint.

With a Rust toolchain, Python 3 and the supplied history, run these commands from the directory containing Cargo.toml. The output folder must be new.

```sh
cargo build --release --locked --features session
python3 tools/astra-session.py renders/first /absolute/path/Jam-01.history.json
```

The helper verifies the full history and puts the song in `renders/first/song`. A sibling `player` directory contains a project-only Codex MCP configuration and the [acid-pal-jam playbook](../integrations/astra-6.3/acid-pal-jam/SKILL.md). The helper leaves global settings alone and makes no model request. The configuration uses absolute paths. Generate a fresh session if the binary or directories move.

When ready, open that player directory in a Codex client offering the model. Project configuration needs to be active for the folder. Confirm that the `acid_pal` server advertises the four tools below. If the model or tools are unavailable, the local studio and scripted example still work. A hosted model session can transmit prompts and tool replies to the provider. The local Rust server itself uses only stdio and files.

```sh
codex --cd renders/first/player --model gpt-6.3-astra
```

Suggested prompt

> $acid-pal-jam Check my last decisions. Keep the low D and give bars 81–84 a new answer. Try a sparse pickup, a slide across a bar line and one late filter rise. Rehearse all three and leave them pending. Tell me where to listen.

## The four tools

| Tool | Purpose |
| --- | --- |
| `jam_history` | Read the eight latest events, including review states and actual decisions. Pass `next_before` as `before` to page backwards. Check the returned tip across pages. |
| `jam_context` | Read `first` through `last` inclusive, up to eight bars. Use optional `at` with a checkpoint, version or proposal ID. Omit it for current music. |
| `jam_rehearse` | Render one plan and the current phrase offline. Return exact step positions, resulting phrase, frame count, peak, RMS, first sample difference above 0.000001 and RMS difference. No file or listening credit. |
| `jam_submit` | Verify one to three plans together. Publish an independent history file with pending proposals. Preserve the playing score, source history, checkpoint and existing decisions. |

Use the full current `head` and `tip` strings from inspection with both rehearsal and submission. A checkpoint changes the tip even if the song stays identical. Specify `first` and `last` for the whole idea. Rehearse one `plan` at a time. Submit a `plans` array with a fresh `batch_id`. Reuse an ID only for an identical retry. The following plan changes one occurrence and shapes four downbeats when used with `first=81` and `last=84`.

```json
{
  "operation_id": "high-answer",
  "note": "The slide lands on a high D in bar 82. The next repeat stays low.",
  "edits": [
    {"bar":82,"step":10,"value":{"note":{"pitch":50,"accent":true,"gate":10,"slide":false}}}
  ],
  "target": [740,0.87,null,320,0.75],
  "curve": "smooth"
}
```

Use 1–16 distinct step changes within 1–8 consecutive bars. A local copy uses a free slot for each bar with note edits. A null preserves a lane. The five targets are cutoff Hz, resonance, env mod, decay ms and accent. See the [earlier guide](phase-3-19.md) for shared pattern edits and standalone automation.

## Return a decision to Astra

1. Save the original file reported by `jam_submit`. Open the file in Chain Studio, listen and decide. Use **Save History** to download a new file.
2. Run the helper again with a fresh folder. Provide the exact outgoing file after `--after`.
3. Open the new session. Ask Astra to check `jam_history`, inspect the accepted or rejected proposal by ID, compare the current bars, and try a fresh answer. The source copy stays unchanged.

```sh
python3 tools/astra-session.py renders/second returned.history.json --after sent.history.json
```

Both files must replay successfully. Unchanged, older and sibling histories fail the continuation check. A valid continuation can contain only a checkpoint or an audition. Check the actual decision in the journal. IDs establish continuity within a trusted local project. There is no automatic merge or identity verification.

Only the operator can stop or resume agent work. The switch is persistent per song directory. A newly imported directory has an independent switch. With the switch off, history and context remain readable. As with the branch server, a client with independent shell access can act outside MCP. Use appropriate host permissions.

```sh
target/release/acid-pal mcp kill renders/first/song
target/release/acid-pal mcp resume renders/first/song
```

## Verification

Follow the [Effect Knobs setup](phase-3-parity.md#reproduce-the-checks). Use fresh output directories. Python 3.11 or later is required for the configuration check. Omit `--codex` to run it without an installed Codex CLI. FFmpeg is needed only for the listening reel.

```sh
cargo test --release --locked --all-features
cargo build --release --locked --features session
python3 tools/jam-demo.py renders/jam
cmp renders/jam/plans.json compositions/ap-001/the-harmonica.jam.json
python3 tools/check-astra-session.py renders/jam/Jam-01.history.json --codex
npm --prefix player run check:parity
npm --prefix player run test:chain
npm --prefix player test
npm --prefix player run test:history
npm --prefix player run test:history:browser
python3 tools/jam-reel.py renders/jam/Jam-01.history.json renders/audio
```

The comparison renderer uses the original bar clock, one preceding bar of silent warmup where available, and 96-frame tapers in the player. A short warmup can leave different oscillator or filter state from a full export. The raw MCP measurements precede those tapers. The matched reel applies a constant gain per excerpt. The effect of peak and loudness differences remains audible in the unadjusted studio comparison.

See [ADR 0044](adr/0044-versioned-jams.md) for the version guarantees and [the roadmap](roadmap-review.md) for outstanding work.

### Recorded Linux checks

- The release build passed 186 Rust tests. Twelve device tests require a private JACK graph and were skipped. All 62 JavaScript tests passed. The history suite needs permission to launch the Rust CLI.
- Chromium compared 1,808 visible button states with the headless native adapter across 16 actions. Both editors saved the same 40,463 bytes. On a disposable copy, complete playback of Slingshot on both sides enabled acceptance. The returned history passed the ancestry check. Undo restored the exact AP-001 score.
- Both DAW and Live exports retained every master sample when the six signed 24-bit stems were summed. Five Pressure ZIPs matched Phase 3.19 byte for byte.
- The release session configuration parsed in Codex CLI 0.172.0-alpha.2 using a temporary configuration directory. A local stdio client verified the four tools, actor and exact journal tip. The setup test made no model request.
- The reel measured −24.00, −23.99, −24.00 and −24.04 LUFS in playback order. The highest true peak was −1.52 dBTP. Each clip contains 486,761 mono frames at 48 kHz.

Real device xruns at 512 frames or less, a dry TB-303 comparison, native Mac work and an actual Astra model session remain open.
