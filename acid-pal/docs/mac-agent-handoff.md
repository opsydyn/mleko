# Mac agent handoff · ACID PAL 3.61

Test the **head of the PR that contains this file** on a Mac. PR #69 is the merged base. The main question is whether a player can record a complete Countercurrent duet, hear Astra respond, save a favourite and replay it without glitches at **512 and 256 frames**.

Keep the current Mleko checkout intact. Use a new sibling worktree and preserve the first results before changing any code. Keep recordings and reports local. Return the report to the operator. Leave merging, pushing and publishing feedback to the operator.

## 1. Get the exact revision

Start in the local `opsydyn/mleko` clone. Verify `git remote get-url origin` points there. Set `PR` to the number in the pull request URL. Use the same Bash session below or carry the printed paths forward.

```bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
git status --short --branch
git fetch --no-tags origin "refs/pull/${PR:?Set PR to the pull request number}/head"
head_sha=$(git rev-parse 'FETCH_HEAD^{commit}')
run=$(mktemp -d "$(dirname "$PWD")/acid-pal-mac-XXXXXXXX")
git worktree add --detach "$run/source" "$head_sha"
export results="$run/results"
mkdir "$results"
cd "$run/source/acid-pal"
git rev-parse HEAD | tee "$results/revision.txt"
printf 'Project %s\nEvidence %s\n' "$PWD" "$results"
```

Match the full SHA to the current GitHub PR head. If it advanced, record the revision actually tested. Read [AGENTS.md](../AGENTS.md), [handoff](HANDOFF.md), [architecture](ARCHITECTURE.md), [acceptance](ACCEPTANCE.md) and [3.61](phase-3-61.md). All remaining commands run from this worktree's `acid-pal/`.

## 2. Build in a logged-in macOS desktop session

Use macOS 13+, Xcode Command Line Tools, stable Rust via rustup, Node 24, npm and Python 3. Keep the adjacent Effect Knobs package and Pleat archives. The first build needs network access. Close other ACID PAL instances and lower monitoring volume before starting playback.

```bash
unset ACID_PAL_DIST ACID_PAL_COUNTERCURRENT ACID_PAL_EVOLUTION ACID_PAL_MAC
export CARGO_TARGET_DIR="$PWD/target"
{
  sw_vers
  uname -m
  sysctl -n hw.model
  xcode-select -p
  rustc -V
  node -v
  npm -v
  python3 --version
} | tee "$results/host.txt"
bash tools/build-studio.sh 2>&1 | tee "$results/build.log"
app=$(sed -n 's/^Built and checked //p' "$results/build.log" | tail -1)
test -x "$app/Contents/MacOS/acid-pal-studio"
cargo test --locked --release --features studio,arrangement --bin acid-pal-studio 2>&1 | tee "$results/desktop.log"
export ACID_PAL_DIST="$app/Contents/Resources"
npm --prefix player run test:chain:native 2>&1 | tee "$results/bridge.log"
npm --prefix player run test:native 2>&1 | tee "$results/knobs.log"
npm --prefix player run test:parity 2>&1 | tee "$results/parity.log"
unset ACID_PAL_DIST
open "$app"
```

The build signs and verifies the app, runs `--check-dials`, `--self-check` and `--check-chain`, then prints the exact bundle path. Report any storage warning and rely on explicit saves. If a check fails, retain its log and identify the first failing command. Keep Gatekeeper enabled.

## 3. Exercise actual audio

Record the selected output model, connection type, sample rate, macOS version, power mode and any concurrent audio software. Use one output and one active transport at a time. Keep Eco off for the baseline. Log audible clicks with the bar and elapsed time, including whether the operator was listening. Never infer audibility from a meter.

Run the following sequence at **512**, then **256**. Select the period while stopped and save the evidence before switching. Use fresh filenames under `$results`.

| Window | Test | Expected observation |
| --- | --- | --- |
| Main | Play Pressure Evolution to natural completion. | The full 36 bars finish. Copy the report with **⌘T** before starting another pass. |
| Main + **⌘K** | Record and move each voice knob from both windows. Stop, save and replay. | Both panels track the same five values and playhead. Keep a report for each pass. |
| **⌘J** Chain Studio | Start fresh on Countercurrent. Play all 72 bars. | The display shows Core Audio and the device rate. Save the report. The original performance session keeps its own score. |
| **⌘J** duet | Choose **Perform → Jam with Astra**. Wait for KEYS on the LCD. Play **A S D F G H J K**. Use Shift accents, overlap for slides, repeat a short phrase and leave a bar clear. Move both voice strips and try mute and solo. Press **Keep Bar**, let it finish and let the take reach the end. | Astra changes direction and leaves room for a reply. Record any delayed or stuck note. Replay preserves both voices and mixer gestures. |
| **⌘J** review | Cancel Save Take once, then save under a new name. Try **Play A/B**, switch with A and B, stop with Esc, then **History → Save History**. Reopen the history in a fresh session and export a loop ZIP of complete bars. | Cancellation leaves the take available. A/B stays on the same beat. The favourite survives reopening. Inspect the ZIP for WAV, MIDI and source files. |

Check **Esc** on a separate short take. While a live transport is running, trying to start the other native transport should leave the current performance intact. For an input-free live route use **Play → Live Evolve**. If a controller is available, use a fresh score and **Rec → Live Evolve → Direct → MIDI In → Next** as needed, then **Arm**. Confirm the intended input responds, Off releases active notes, and disconnecting while holding a note leaves no stuck sound. Reconnect and explicitly re-arm. Skip only the hardware-specific steps if no controller is available.

## 4. Check the evidence

With the relevant window focused, **⌘T** copies JSON. Paste promptly into a new file, for example `pbpaste > "$results/main-512-play.json"` followed by `python3 -m json.tool "$results/main-512-play.json" >/dev/null`. Chain's **Timing** button also saves a report. Chain retains the most recent 32 passes, so identify the pass by index and mode when reports overlap.

| Source | Read these fields |
| --- | --- |
| Main and ⌘K | Single object with `rate`, `callbacks`, `min_frames`, `max_frames`, `rendered_frames` and `expected_frames`. Compare expected and rendered for natural completion. |
| ⌘J | In `acid-pal/chain-timing/1`, use only `passes[]` with `engine == "coreaudio"`. Record `mode`, `sample_rate`, `blocks`, `min_block_frames`, `max_block_frames`, `rendered_frames` and `midi_rejected`. |
| Both | Record `requested_frames`, `reported_xruns`, `over_budget`, `gaps_over_2x`, `max_fill_us`, `max_gap_us` and `rt_denied`. |

Only credit the requested size when **both observed limits equal it**, the pass completed and the counters are available. Flag any reported xrun or audible dropout. Investigate over-budget callbacks, gaps, rejected MIDI and scheduling denials separately. A long gap alone does not prove a dropout. Separate interrupted runs from completed passes. Keep A/B, Listen, Buffer, browser and offline measurements out of Core Audio results.

If a pass is suspect, preserve it and repeat once with the same settings. Compare with a quiet UI, then try Eco. Quit the app before the independent [CLI device check](mac-testing.md#measure-the-original-performance-window). That short check plays both sizes and does not exercise the duet mixer.

## 5. Optional four-motif test from source

The basic jam needs no downloads beyond the build. For the scripted repertoire, use the 3.61 kit's `Repertoire.history.json` and `Countercurrent-Dialogue.history.json` if available. Otherwise run this after the app build with playback stopped. It renders disposable example performances offline and generates fresh history IDs.

```bash
demo=$(mktemp -d "$results/demo-XXXXXXXX")
unset ACID_PAL_COUNTERCURRENT ACID_PAL_AFTERIMAGE
mkdir "$demo/pairs" "$demo/repertoire"
cargo build --locked --release --features arrangement --bin acid-pal \
    --example second_nature --example afterimage --example countercurrent
bin="$CARGO_TARGET_DIR/release"
"$bin/examples/second_nature" "$demo/second"
(cd player && ACID_PAL_DIST="$demo/pairs" ACID_PAL_DEVELOP="$demo/second" node moment-demo.mjs)
python3 tools/afterimage-pairs.py "$demo/pairs/Glide.history.json" "$demo/picks" --cli "$bin/acid-pal"
"$bin/examples/afterimage" "$demo/picks" "$demo/after"
(cd player && ACID_PAL_AFTERIMAGE="$demo/after" ACID_PAL_REPERTOIRE="$demo/repertoire" node repertoire-demo.mjs)
"$bin/examples/countercurrent" "$demo/repertoire" "$demo/current"
(cd player && ACID_PAL_COUNTERCURRENT="$demo/current" ACID_PAL_DIST="$demo/pairs" node moment-demo.mjs)
cmp compositions/ap-001/countercurrent.json "$demo/current/Starter.json"
printf '%s\n' "$demo/repertoire/Repertoire.history.json" "$demo/pairs/Countercurrent-Dialogue.history.json"
```

In a fresh Countercurrent session choose **Review → History → Load Pick**, select the repertoire file and enable **Use Memory**. Close History and choose **Perform → Jam with Astra**. Leave bars 4–6 clear. Expect **Call** at bar 5 from saved bar 9 and **Answer** at bar 6 from saved bar 49. Stop and save. Choose **Edit → Open** and select the Dialogue history for an independent two-bar comparison. See the [listening map](phase-3-60.md).

## Return to the operator

Give the PR URL, tested SHA, Mac and interface details, build result and evidence directory. Use one row per pass. Mark unavailable measurements as **untested**. Include exact reproduction steps, first failing bar, log filename and whether the problem repeated. Keep a failed baseline separate from any later fix.

| Window / mode | Requested | Actual min–max | Hz | Frames / blocks | XR | Over budget | Gaps >2× | RT denied | MIDI rejected | Audible result | File / pass |
| --- | ---: | --- | ---: | --- | ---: | ---: | ---: | --- | ---: | --- | --- |
| | | | | | | | | | | | |
