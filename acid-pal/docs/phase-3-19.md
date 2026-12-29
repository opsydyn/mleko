# Phase 3.19 · Review an edit inside a full song

## Listen to pattern 13

1. Open **ACID-PAL-Chain.html** in a desktop browser at low volume. Choose **AP-001 → History → A/B Review → Listen**. Alternatively, open **The-Harmonica.history.json** to keep the checkpoint and project IDs from the CLI handoff. Both start with six pending proposals and the original 192-bar song.
2. **A · Score** plays the original. **B · Plan** plays `81-only`. Let each side play through step 10 of bar 81. A check mark appears on the side you have played. The loop stays in time when you switch.
3. Press **Stop → Later**. Use **‹** to select `13-shared`, then **A/B Review → Listen**. The first change is the same. Listen for the repeat during bar 82.
4. To keep comparing, use **Later**. **Accept** applies the displayed change to the full song after both sides have played and playback has stopped. **Reject** records the decision and leaves the song unchanged. **Save History** carries the score, versions, plans, decisions and listening references between the player and Rust. Reopening requires a fresh listen.

The three WAVs in the package use the same gain as the studio comparison. Each is a 5.07-second excerpt of bars 80–82 at 142 BPM. All three are mono, 48 kHz, 24-bit PCM. The first bar sets up the phrase.

| File in Audio | At 2.65 seconds | At 4.34 seconds |
| --- | --- | --- |
| A-Original.wav | A♯2 | A♯2 |
| B-Bar-81.wav | Accented D3 | Back to A♯2 |
| C-All-10.wav | Accented D3 | Accented D3 again |

The two D3 versions first diverge from A at frame 126,965. They first diverge from each other at frame 208,091. The excerpts keep the same peak of 0.47643 and preserve the differences in average level. `Audio/Audition.json` includes the player buffer hashes and signed PCM hashes.

## What acceptance would change

| Plan | Effect in The Harmonica |
| --- | --- |
| `81-only` | Copy pattern 13 to slot 21, raise and accent step 10 there, and assign that slot to bar 81 only. |
| `13-shared` | Change step 10 of pattern 13 at bars 81, 82, 83, 85, 86, 89, 90, 93, 97 and 99. Only 81 and 82 fall in this preview. |
| `octave-lift` | Transpose a local copy up one octave at bar 89. |
| `five-lanes` | Draw a smooth ramp from the original settings at 81 to five new targets at 84. The first changed downbeat is at 82. |
| `late-answer` | Assign a new 16-step pattern at bar 93 with a short pickup and falling slide. |
| `mirage` | Exchange the order of *Mirage* and *Signals*. This earlier section proposal uses the original long comparison. |

The five new examples are alternatives prepared by the local MCP server. All six proposals refer to one exact musical version. An edit elsewhere in the song makes them stale. Undo can restore the original score and still creates a new history entry. Request a fresh review against the current version before deciding. Older comparisons remain available for listening. The example history contains no approvals, rejections or audition credits.

## Propose from a local MCP client

Use the [local server instructions](phase-2-mcp.md#run-the-server) with `compositions/ap-001/the-harmonica.json` as the branch project source. Check `studio.inspect` and `pattern.read` first. The examples below assume the original AP-001 revision 66. Bars, patterns and steps start at one.

Pass these arguments to `song.propose` for a single occurrence.

```json
{
  "expected": 66,
  "operation_id": "lift-81",
  "note": "Try a higher accented landing before the low repeat.",
  "change": {
    "kind": "step", "scope": "local", "bar": 81, "step": 10,
    "value": {"note": {"pitch": 50, "gate": 10, "accent": true, "slide": false}}
  }
}
```

Save the response's `structuredContent.review` object as a JSON file and use **Load Plan** on the matching score. Inspect `impact` for the whole edit and `window` for the shorter audition. Use a fresh operation ID for each distinct proposal. The server cannot approve a plan or start transport.

- Set `scope` to `shared` to edit the source pattern everywhere. A `local` change consumes one free slot in the 64-pattern bank. Both validate the complete score, including slides into subsequent bars.
- Use `kind: "pattern"` with `bar`, `scope` and 16 `steps`, or `kind: "transform"` with `bar`, `scope` and a nested transformation in `change`. See [the generator](../tools/song-reviews.py) for exact arguments.
- Automation uses `{"kind":"automation","first":81,"last":84,"curve":"smooth","target":[1420,0.91,0.6,280,0.87]}`. Targets are cutoff in Hz, resonance, env mod, decay in ms and accent. A null target leaves that lane alone. Use equal first and last bars for a single point.
- To hear a passage from main, pass `{"branch":"main","expected":66,"main_revision":66,"window":{"first":80,"last":82}}` to `audio.render` or `audio.analyse`. A fork requires its own revision. The audio tools use the selected score and return the actual frame count. Chain Studio also tapers the ends of its looping comparisons.
- To submit a fork named `solo` at revision 67 that changes only pattern 13, pass `{"expected":66,"bar":81,"proposals":[{"branch":"solo","revision":67}]}` to `composition.submit`. Load the returned file in Chain Studio. This route requires an agent-owned branch and a single conflict-free shared pattern. Omitting `bar` keeps the full-song Variations workflow.

## Timing and limits

A new song review adds one bar of audible context before and after the requested range where possible. One further preceding bar primes the synth silently. The per-side limit is 120 seconds including this warmup. A request near the end costs the same synthesis work as a similar passage near the start. All downbeats use the original 48 kHz sample clock.

This short warmup can leave different oscillator phase or filter state than playback from bar 1. Use the full export to judge the final master. Earlier arrangement comparisons retain their renderer and saved hashes. The [decision record](adr/0043-bounded-song-reviews.md) describes the two formats and approval checks.

## Verify

Use the [Effect Knobs build setup](phase-3-parity.md#reproduce-the-checks). Start in the directory containing Cargo.toml. The Python browser tests need Chromium and Playwright. Keep the same `ACID_PAL_DIST` for each step if set.

```sh
cargo test --release --locked --all-features
cargo build --release --locked --features session
python3 tools/song-reviews.py > /tmp/acid-pal-plans.json
cmp /tmp/acid-pal-plans.json compositions/ap-001/the-harmonica.plans.json
npm --prefix player run check:parity
npm --prefix player run test:chain
npm --prefix player test
npm --prefix player run test:history
npm --prefix player run test:history:browser
python3 player/check_chain_storage.py
ACID_TEST_LONG_REVIEW="$PWD/compositions/ap-001/the-harmonica.review.json" python3 player/check_chain_sections.py
```

The Linux run passed 180 Rust tests and 60 JavaScript tests. Twelve device tests require a private JACK graph and were skipped. Chromium checked approval, rejection, reload, stale plans, exact undo and recovery on disposable copies. The shared web and headless native adapters agreed on 1,792 button states across 16 actions. Both DAW and Live exports retained all 1,920,000 signed 24-bit master samples when the six stems were summed. Five Pressure ZIPs matched the Phase 3.18 build byte for byte.

These offline results leave the ≤512-frame device xrun target and physical TB-303 comparison open. The native Mac window and device testing remain deferred.
