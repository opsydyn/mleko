# ACID PAL · Musical branches

A project keeps the source score, named variations and their history together on disk. Each command runs locally. The instrument can play an exported score with the same Phase 1 CLI. Branches here are musical versions and have no effect on Git.

To audition changes interactively, open the project ZIP in [ACID PAL Variations](phase-2-variations.md). The offline panel compares main with the proposed result and exports a project that reopens in this CLI.

## Listen to the two edits separately and together

**ACID-PAL-Branches.wav** contains four consecutive takes. The same two-bar AP–001 line plays twice per take at 142 BPM with 54% swing. Each starts on a fresh downbeat with the Evolution saw, identical panel settings and a single fixed gain. The five-millisecond end fade comes from the normal renderer. Start at low volume.

| Start | Branch | What to listen for | Integrated LUFS |
| ---: | --- | --- | ---: |
| 0:00.00 | `main` | Original D line and the falling octave slide | −22.000 |
| 0:06.76 | `turn` | The first bar opens an octave higher. The held D now slides down to C. | −22.000 |
| 0:13.52 | `pulse` | The first bar returns. A rotated second bar changes the accent spacing and slides into the repeat. | −21.999 |
| 0:20.28 | `combined` | Both edits play together. The slide into the second pass now lands on the higher D. | −22.000 |

Each raw take is 324,507 frames of 48 kHz mono 24-bit PCM. The listening copies use the [existing loudness matcher](../tools/pressure_ab.py) and FFmpeg EBU R128 measurements. Their highest measured true peak is −3.04 dBTP. Use the raw takes for byte comparisons.

## Recreate the project

Run from the directory containing Cargo.toml. The demo keeps `main` unchanged and approves a merge into a fresh fork called `combined`. Use a new destination on a local filesystem that supports hard links.

```sh
cargo build --locked --release
pal=target/release/acid-pal
out=renders/branches-v1
mkdir -p renders
mkdir "$out" "$out/scores" "$out/raw"
p="$out/branches"
"$pal" branch "$p" init compositions/ap-001/line.json
"$pal" branch "$p" fork turn --expect 0
"$pal" branch "$p" transform turn --expect 0 --pattern 1 reverse
"$pal" branch "$p" fork pulse --expect 0
"$pal" branch "$p" transform pulse --expect 0 --pattern 2 rotate -4
"$pal" branch "$p" transform pulse --expect 1 --pattern 2 accents 5 --offset 1
"$pal" branch "$p" transform pulse --expect 2 --pattern 2 mutate --seed 303 --amount 25
"$pal" branch "$p" fork combined --from turn --expect 1
"$pal" branch "$p" merge pulse --into combined --expect 1 --source-rev 3
"$pal" branch "$p" merge pulse --into combined --expect 1 --source-rev 3 --approve
"$pal" branch "$p" list
"$pal" branch "$p" diff main combined --json
"$pal" branch "$p" log
for name in main turn pulse combined; do
  "$pal" branch "$p" export "$name" "$out/scores/$name.json"
  "$pal" branch "$p" render "$name" "$out/raw/$name.wav" --evolution --loops 2
done
(cd "$out" && sha256sum -c ../../tests/branches-v1.sha256)
```

The last check covers the base, eight operations, four scores and four raw renders from a Linux x86-64 release build with Rust 1.101.0. On macOS use `shasum -a 256 -c`. The floating-point audio bytes still need independent cross-platform testing.

## Make a variation

Use `--pattern` for the **stored pattern number**, starting at 1. Every occurrence receives the change. For instance, pattern 2 in Pressure Evolution plays at bars 2, 5 and 31. The order, panel movements, tempo and swing remain intact. Supply the branch's current revision to `--expect`. Run `list` to find it. A fork inherits its source revision. The project-wide operation number in `log` is independent of the revision.

| Transform | Meaning |
| --- | --- |
| `rotate -4` | Move four sixteenths earlier, wrapping at 16. Positive offsets move later. A slide may cross the bar line. |
| `reverse` | Reverse attacks and rests, hold each tie after its note and reverse the direction of each internal slide. |
| `invert 41` | Reflect pitch around MIDI 41. Every note must remain in 12–96. |
| `transpose -5` | Shift by five semitones down. |
| `accents 5 --offset 1` | Replace accent flags with five evenly spaced pulses over the note onsets. Shift by one note. Zero pulses clears accents. |
| `vary --seed 303 --octave 35 --accent 30 --slide 25 --gate 40` | Change independent proportions of eligible notes with the same generator as the browser. The listed amounts are the defaults. |
| `mutate --seed 303 --amount 25` | Give each note a 25% chance of an octave, gate or emphasis change. Reuse the same starting revision, seed and amount for the same result. |

Preview a change without advancing any branch. Drop `--preview` to save the change. Add `--json` to a diff for a machine-readable list of the old and new cells. The text diff uses MIDI 60 for C4. A slide holds the gate to its next note, so the stored gate fraction is used only when the slide does not continue.

```sh
"$pal" branch "$p" transform combined --expect 2 --pattern 2 --preview invert 41
"$pal" branch "$p" diff main combined
```

For a one-off edit outside a project, write a fresh score directly.

```sh
"$pal" transform compositions/ap-001/line.json renders/inverted.json --expect 0 --pattern 1 invert 41
```

## Review and restore

Use `merge` without `--approve` to inspect the proposed changes to the receiving branch. Review both revision numbers. Stale revisions, different edits to the same pattern and invalid combinations of slides and rests fail before saving. To resolve a conflict, fork the version you prefer and replay selected edits from the other branch's log.

A revert copies the earlier music into a new revision. In this example, revision 1 of `combined` contains the first-bar edit it inherited from `turn`. Revision 2 holds the merge. Reverting to 1 creates revision 3. The merged music stays available for export, or for another revert to 2.

```sh
"$pal" branch "$p" revert combined --expect 2 --to 1 --preview
"$pal" branch "$p" revert combined --expect 2 --to 1
"$pal" branch "$p" export combined renders/previous-merge.json --revision 2
```

Keep the whole project directory when making backups. Leave `base.json` and `history/` untouched. The [design decision](adr/0019-musical-branches.md) covers the file format, validation and merge rules. The [Phase 1 real-time and hardware checks](benchmarks/phase-1-evolution.md#timing-and-xruns) remain outstanding.
