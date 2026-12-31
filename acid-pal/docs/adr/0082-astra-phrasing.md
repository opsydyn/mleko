# ADR 0082 · Let the player shape Astra’s articulation

## Context

Two four-note calls on the same grid can ask different questions. In the
previous Hypnotic reply, moving the only accent from note two to note three
still accented the first and last notes. A single overlap among four attacks
also fell below the 40% learned legato threshold. The capture code had
already kept the individual gestures. The reply reduced them to averages.

## Decision

Use the same rule in Direct and Exchange. Keep the existing personality,
placement, register and attack budget. Read the attack that supplied each
pitch in phrase order, including across a wrap or repeat. This requires no
extra persisted state.

- For calls with accented and plain notes, let the corresponding attacks
  carry the accents. When the shortened reply omits every accent or the
  call has no contrast, keep the personality and eight-call fallback.
- A played overlap can glide into an adjacent reply note. With space after
  it, extend by one sixteenth instead. An ordinary held note may extend but
  does not request a glide. Industrial stays clipped and Psychedelic keeps
  its characteristic pickup. Infer connections from history only when the
  selected notes contain no connections.
- Offset the eight-call mean gate by the difference between this note’s
  gate and the call’s mean. Clamp the result to 1–11 twelfths of a step.
  Keep the two-thirds personality weighting and the existing rounding.
  Even playing therefore retains the earlier gate behaviour.

Space still has the last word on reserved steps, note budget, maximum gates
and safe exits. A cropped accent can disappear. Never add a note to make
room for a gesture. Manual cues, held keys, incoming slides and bank limits
retain priority. Saved repertoire quotations use their recorded rows.

Only newly generated live replies change. Replay reads the performed
patterns in the take. No change to the take format, audio clock, synth,
bridge messages or controls. The callback uses the existing fixed row and
a local mask of source positions.

## Verification

Use the [Jam listening check](../phase-3-61.md#try-two-calls). The
[style tests](../../src/studio/chain/midi/style.rs) cover an isolated
overlap, a held note, contrast across four personalities, shortened
replies and the eight-call history. The [Direct test](../../tests/arrangement/direct.rs)
plays both calls in Jam mode, checks the isolated Astra stem and compares
the reloaded take to the live mix at different block sizes.

Regenerate both [Countercurrent runs](../phase-3-60.md#reproduce) from
the same repertoire before comparing native Rust to WebAssembly. Check
the source rows at bars 5 and 6 and compare the other non-response rows
to the earlier build. Replaying an older take and regenerating a new jam
from its inputs are separate tests. A sample match does not measure device
timing or musical preference.
