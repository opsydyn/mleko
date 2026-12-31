# Mleko laboratory on Mac

[PR #72](https://github.com/opsydyn/mleko/pull/72) · [Mac verification and open release gates](VERIFICATION.md)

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
npm run build:lab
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

Expect 1,175 Node tests and engine parity checks, including nine Spectrum cases. The second command for Spectrum repeats those nine and runs muted Chromium against generated pulses. Inspect dist/Synapse-Spectrum.png and dist/Synapse-Spectrum-Mobile.png. Linux passed these checks. Mac playback and genre accuracy on music remain open.

## Run the players

Run `npm start` from apps/conductor. Visit http://127.0.0.1:8765/ for the generated files. Keep the static server on loopback.

| Player | Mac checks |
| --- | --- |
| [Mleko](http://127.0.0.1:8765/Mleko.html) | Switch between Ice, Lacquer, Phantom Midway and Taffeta. Open Moiré and edit a patch in both directions. Try Ibiza in the Stage score editor. |
| [Prism](http://127.0.0.1:8765/Prism.html), [Refrain](http://127.0.0.1:8765/Refrain.html), [Continuum](http://127.0.0.1:8765/Continuum.html) | Check style changes, phrase returns and redirected morphs. |
| [Carbon](http://127.0.0.1:8765/Carbon.html), [Counterpoint](http://127.0.0.1:8765/Carbon-Counterpoint.html) | Check beat, phrase and key alignment in their respective Carbon variants, then stem handoff. |
| [Conductor Live](http://127.0.0.1:8765/Carbon-Live.html) | Test controls, cue routing, gestures, recording, recovery, replay and export in a fresh profile. |
| [Synapse](http://127.0.0.1:8765/Synapse.html) | Start with the synthetic rehearsal. Use the dedicated server below for Spectrum. |

For broader Conductor checks install FFmpeg including ffprobe, activate the Python environment and run `npm run verify`. This runs longer recording and recovery tests and writes local evidence. Allow space for temporary media. Run this suite by itself. Concurrent browser tests can push the live encoder past its three-second backlog limit. Report any backlog failures along with CPU load and whether other tests were running. Rebuild with `npm run build:lab` after changing the players.

Record the display refresh rate and actual render dimensions. Compare Ibiza and Phantom Midway at 1920 × 1080 on physical hardware for 30 minutes each. Report frame times, missed frames, A/V drift, audio dropouts and memory growth. Compare against WebGL where available. Linux smoke checks cannot establish Mac performance. Skip unavailable equipment and report it.

The [49 original imports](MILESTONES.md) are in the second parent history of the lab merge. Use a full Git checkout to inspect them. Keep the supplied WASM files in dist when cleaning generated HTML.

## Audition Spectrum locally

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

> Follow apps/conductor/MAC-HANDOFF.md in the isolated worktree. Run the automated suite first, then check Instruments, Conductor Live and Synapse Spectrum. Record which players and hardware you tested. Use only approved local audio for listening checks and mark anything you cannot verify as pending. Report failures with timestamps and anonymised evidence. Keep fixes scoped to apps/conductor on a separate branch. Do not merge, publish recordings or change the main app.
