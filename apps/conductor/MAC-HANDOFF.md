# Synapse Spectrum on Mac

Review branch `codex/synapse-spectrum` of opsydyn/mleko. This is a standalone browser lab under apps/conductor. Leave the desktop app, root dependencies and other worktrees alone. Use the sibling packages/effect-knobs and vendor/pleat from the same checkout.

## Start from the monorepo root

Use Node 24 with npm and Python 3.11 or newer. Choose an unused worktree path.

```sh
git fetch origin codex/synapse-spectrum
git worktree add --detach ../mleko-spectrum-mac origin/codex/synapse-spectrum
cd ../mleko-spectrum-mac/apps/conductor
git rev-parse HEAD
node --version
npm run setup
npm run synapse:build
node --test --test-isolation=none tests/synapse-spectrum*.test.mjs
```

The checked-in Blood/WASM engine is ready to use. For optional engine development with Blood 0.0.19 and LLVM 19, run `npm run synapse:engine` then rebuild the UI. Report any binary differences separately.

## Automated checks

```sh
scratch="$(mktemp -d)"
python3 -m venv "$scratch/venv"
source "$scratch/venv/bin/activate"
python -m pip install playwright
python -m playwright install chromium
npm test
npm run synapse:spectrum:test
```

Expect 265 Node tests, including nine Spectrum cases. The second command for Spectrum repeats those nine and runs muted Chromium against generated pulses. Inspect dist/Synapse-Spectrum.png and dist/Synapse-Spectrum-Mobile.png. Linux passed these checks. Mac playback and genre accuracy on music remain open.

## Audition locally

```sh
SYNAPSE_SPECTRUM_DIR="$(mktemp -d)" npm run synapse:spectrum
```

Use the printed loopback URL on port 8792 in a fresh Chrome profile. The temporary directory isolates server state. Browser storage is separate. Keep the service local and stop with Ctrl-C.

1. Open Spectrum. Load an authorised local file into A mix, select Approve & analyse and try Hear passage. Check the eight-second audition, seek position and output device. Use files within 600 seconds and 128 MB each.
2. Add a shorter reference and select Approve & compare. Confirm the same dry mix keeps its labels. Rename a copy to a misleading genre and repeat. Check that no tag or name determines the result.
3. Try contrasting material, including quiet openings, drops, live instruments and ambiguous transitions. Record expected and observed labels with timestamps, runner-up scores and margins. Check Next uncertain, manual correction, reset and Unload.
4. In the score, exclude a winning genre or raise the margin and reapply. A rejected winner should stay unresolved. Check private mode. Leave listening history and preference learning off unless the owner explicitly opts in.
5. Check Retina and narrow layouts, playback glitches, console errors, CPU and memory after repeated loads. Report macOS version, chip, browser, Node, commit and reproduction steps. Keep recordings, listening data and private screenshots out of Git.

## Prompt for the local agent

> Follow apps/conductor/MAC-HANDOFF.md in the isolated worktree. Run the automated suite first. Use only approved local audio for listening checks and mark anything you cannot verify as pending. Report failures with timestamps and anonymised evidence. Keep fixes scoped to apps/conductor on a separate branch. Do not merge, publish recordings or change the main app.
