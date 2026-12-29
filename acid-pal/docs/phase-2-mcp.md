# Phase 2.3 · Agent review

Download **ACID-PAL-Agent-Review.html** and open it in a current browser. The file contains the original Pressure Evolution score and three unapproved proposals from Codex. Allow a few seconds for local rendering. Start at low volume. The Rust MCP server is needed only to create new proposals.

For a versioned song, see the [four jam tools](phase-3-20.md#the-four-tools). The eleven tools below belong to the separate pattern branch server.

## Listen

Press **Play** or **Space**. The first downbeat is bar 29. **A** plays main. **B** plays the selected proposal as it would sound after merging. **1**, **2** and **3** select the three proposals. The first selection of a new branch needs a fresh render. A/B switches keep the beat. Use **Full** to listen from bar 1 or **Loop 29–36** for the endings. **L** toggles these views. **Esc** stops and rewinds.

**Pressure-Endings.wav** plays the same four endings consecutively. Each cut is eight bars at 144 BPM with 52% swing. The saw, patch and automation are identical in every version.

| Start | Take | Listen for | LUFS | dBTP |
| ---: | --- | --- | ---: | ---: |
| 0:00.00 | A · Main | The original octave drop at step 7 | −22.001 | −2.30 |
| 0:13.33 | 1 · Glide | D slides up to F, then the last bar joins two low Ds | −22.001 | −1.98 |
| 0:26.67 | 2 · Lift | A two-octave jump at step 7 and a falling C to D slide in the last bar | −22.000 | −2.58 |
| 0:40.00 | 3 · Punch | Accents on steps 4, 8 and 12 against shorter gates | −22.000 | −2.85 |

Codex inspected the score over MCP and chose two deterministic edits per take. Pattern 18 plays in bars 29, 30 and 33. Pattern 19 plays only in bar 36. The first 2,240,000 frames of the raw 48 kHz performances agree exactly. Auditioning the entire performance applies one constant trim per side. The loop is independently matched and includes brief edge fades. Full WAV exports preserve the entire performance. The table reports FFmpeg EBU R128 measurements of the individual reel clips.

Choose **Approve** to arm B and **Merge** to apply it to this browser copy. Changing a dial or branch clears approval. **Undo** restores the previous main as another revision. **Save ZIP** keeps the journal, settings, scores, comparison measurements, full matched WAVs and [MIDI files](phase-2-midi.md). Extract its `branches` directory to continue in the CLI. Save before opening another project. Browser storage can be temporary.

Use **Open** in the updated [Variations studio](phase-2-variations.md) to load a fresh `.acid.json` review. A review contains a complete snapshot. The native project can change independently. Opening or approving a file sends nothing back to a running agent. To retain a change in an existing native project, a human can preview and approve the [revision-checked CLI merge](phase-2-branches.md) there after confirming both heads still match the review.

## Run the server

Use a recent Rust toolchain and a local filesystem with hard links. From the ACID PAL directory containing Cargo.toml, initialize a new project once.

```sh
cargo build --locked --release
mkdir -p renders
pal=target/release/acid-pal
project=renders/session
"$pal" branch "$project" init compositions/ap-001/pressure-evolution.json
```

Configure a local MCP client to start one process per session. Supply absolute paths. For clients that accept an `mcpServers` configuration, use this shape.

```json
{
  "mcpServers": {
    "acid-pal": {
      "command": "/absolute/path/acid-pal/target/release/acid-pal",
      "args": ["mcp", "serve", "/absolute/path/acid-pal/renders/session", "--actor", "codex"]
    }
  }
}
```

The server uses standard input and output. It binds no port and runs no model. The client chooses the edits. Use a trusted local client and only the permissions it needs. Actor names are labels chosen by the operator. Filesystem or shell access outside MCP bypasses the tool permissions.

### Human override

In another terminal at the same project root, run `target/release/acid-pal mcp kill renders/session`. This stops agent edits, publication and offline rendering across processes and restarts. Static inspection and human controls stay available. Use `target/release/acid-pal mcp resume renders/session` to allow new requests. A locked score stays locked. Neither command is exposed to the agent.

### Eleven tools through Phase 3.19

The two-minute limit applies to audio work. Long songs support inspection, forks, transformations, diffs and [short song reviews](phase-3-19.md#propose-from-a-local-mcp-client). The audio tools accept a one-based inclusive `window` with `first` and `last`. Include one bar of silent warmup in the budget when the first audible bar follows bar 1. Whole-song audio and Variations submissions retain their original duration check.

| Tool | Purpose |
| --- | --- |
| `studio.inspect` | Check actor, enabled state, lock, revisions, branch ownership, tempo, swing and pattern order. |
| `instrument.inspect` | Read the Evolution patch, pattern cutoffs and bar automation. |
| `pattern.read` | Inspect notes and gates for one stored pattern and find every bar using it. |
| `composition.fork` | Start a new named fork from the expected main revision. |
| `pattern.transform` | Edit one pattern on your own fork. Supply the expected revision, a listening note and one of vary, mutate, reverse, rotate, transpose, invert or accents. |
| `composition.diff` | Compare main with a proposed merge. A conflict permits only a source comparison. |
| `audio.analyse` | Synthesize offline and return frames, duration, sample peak and RMS. |
| `audio.render` | Also write a raw Evolution mono 48 kHz 24-bit WAV under `agent-output`. |
| `arrangement.propose` | Return a read-only [section and automation proposal](phase-3-10-15.md) for human review in Chain Studio. |
| `song.propose` | Propose an individual step, transformation, 16-step pattern or five-lane automation range. Save the returned `review` object for Chain Studio. |
| `composition.submit` | With `bar`, package one owned branch changing one shared pattern as a Chain Studio review file. Otherwise pin up to three edited forks in an unapproved `review-*.acid.json` for Variations. |

Use the input schemas returned by `tools/list`. Pattern and bar numbers start at 1. Fork and transform calls require a unique operation ID per actor. Reuse the ID only with identical arguments after a lost response. An edit from a human ends agent ownership of that branch. A failed revision check requires a fresh inspection. MCP accepts seeds up to 9,007,199,254,740,991. The four-digit studio display can recall `vary` settings for seeds through 9999. The journal always retains the original recipe.

For example, fork from main at revision 0 with `composition.fork` and arguments `{"name":"glide","expected":0,"operation_id":"glide-fork"}`. Here is the first `pattern.transform` call for that ending.

```json
{
  "branch": "glide",
  "expected": 0,
  "operation_id": "glide-18",
  "pattern": 18,
  "change": {"kind":"vary","seed":339,"octave":0,"accent":0,"slide":75,"gate":50},
  "note": "Link D to F and C to D. The shorter downbeat leaves space for the slides."
}
```

Check `composition.diff` with `{"branch":"glide"}`. After just this first edit, pass `{"branch":"glide","expected":1,"main_revision":0}` to either audio tool. Submit the one-edit version with `{"expected":0,"proposals":[{"branch":"glide","revision":1}]}` or continue editing. The shipped takes each have two edits and revision 2.

## Reproduce the three proposals

The [client script](../tools/mcp_variations.py) replays the chosen edits through the official Python MCP SDK. Run in a Python environment with the SDK and jsonschema. Use a fresh project directory. Only the optional reel requires FFmpeg with ebur128. For browser builds use Node 22.18 or newer and the Rust wasm32-unknown-unknown target. Keep the sibling Effect Knobs and Pleat packages from the source bundle.

```sh
cargo build --release --locked
cargo test --release --locked --features variations --test studio --test mcp
python3 -m pip install mcp==1.29.0 jsonschema==4.26.0
python3 tools/mcp_variations.py renders/endings
python3 tools/agent_reel.py renders/endings renders/listening
rustup target add wasm32-unknown-unknown
cd player
npm ci
npm run variations
node variations.mjs --review ../renders/endings/agent-output/review-9-3-6-9.acid.json
```

The last command writes the preloaded HTML and a standalone review file into `player/dist`. For browser tests install Playwright for Python and set `CHROMIUM` to an installed Chromium if it is not on PATH. From `player` run the following.

```sh
python3 check_agent.py
node verify-agent.mjs ../renders/endings
```

On Linux x86-64 with Rust 1.101.0, the SDK negotiated MCP 2025-11-25. A second project produced identical history, review and native WAV bytes. Native and WebAssembly agreed at every 24-bit sample across the four 2,880,000-frame takes. The test also verified the matched WAV exports and both listening ranges. The main raw take matched the frozen [Rust reference](adr/0018-rust-reference.md). Chromium used a muted local test origin with external requests blocked. Real-time xruns at 512 frames or less, physical hardware and subjective listening approval remain open. See [ADR 0021](adr/0021-local-mcp.md).
