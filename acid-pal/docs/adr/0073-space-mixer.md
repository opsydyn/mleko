# 0073 · Give the player a separate mixer and room in the phrase

## Defaults and intent

Keep [Direct Duet](0072-direct-duet.md) and [Exchange](0071-midi-exchange.md) unchanged when the player leaves Space off. Give the performer two independent types of control. Mixer changes affect the sound at the next render block. Space changes what Astra decides to play at the next safe downbeat. Muting the player retains input to the musical policy. Soloing a part never stops the other oscillator, transport or automation.

The default Astra and player trims are both 100%. The two voices then use the original Direct balance. With both trims positive, let a be the Astra trim, b the player trim, and e the player's smoothed gate level. The mix is

```
Astra × (a − 0.54 × a × b × e) + Player × (0.54 × b)
```

The player signal already includes e. With one audible voice the other coefficient goes to zero and the audible voice gets its own trim. Muting takes precedence over solo. Two solos leave both routes eligible. Each simultaneous switch ramps the matrix over five milliseconds. Frame-zero setup applies immediately. The dry and wet coefficients stay bounded throughout a switch. Solo exports via Take::replay_part remain isolated before the matrix.

The player starts on the existing square patch. Reuse the engine's panel ranges, decay conversion and smoothing for the five player controls. The player keeps its settings between phrases even when the silent filter resets. Existing score and arrangement controls belong to Astra. Stopped mixer preparation stays local to the open studio. Replay overrides ride above the moving recorded targets until Follow Take or Stop. Buffer and loops display the rendered settings and disable live editing. A lane punch keeps the complete mixer and monitor tracks.

## Storage and scheduling

Take v1 adds a sparse optional mix array. Entries have a render frame, lane index and finite value. Lanes 0–4 are player cutoff, resonance, envelope amount, decay and accent. Lanes 5–6 are Astra and player trims. Lanes 7–8 are their mutes and 9–10 their solos. Flags accept only zero or one. Trims run from zero to one. Store changes in strict frame and lane order. A stop may share a frame with the last applied change. Recording reserves 16,384 changes before playback and rejects an overflowed take. Absent arrays retain the prior bytes. A score on its own cannot recover the mixer or the player's notes.

The worklet writes the last target for each of sixteen controls into fixed WebAssembly memory and marks a bit per changed lane. Each quantum makes one Rust call to consume the changes, render and return completion. Stop also drains pending controls before starting the fade. MIDI events stay ordered. The 77-number transferable status packet adds mixer targets, the Space flag and the current count of freed sixteenths. The display cannot drive the audio clock.

## Musical rule

Space is opt-in on Direct. The policy starts with the current personality's proposed answer. Protect all sixteenth cells occupied by the last human call, including ties, plus cells occupied in both of the preceding two calls. Protect the first beat when the performer holds a key over the boundary. Prefer an accent, then spread surviving attacks across the bar. Preserve their pitches and phase. A removed destination ends the slide at its source. A cropped tie cannot survive without its note.

| Occupied call cells | Maximum attacks | Longest gate in twelfths |
| --- | ---: | ---: |
| 1–4 | 6 | 11 |
| 5–8 | 3 | 8 |
| 9–12 | 2 | 6 |
| 13–16 | 1 | 4 |

For nine or more occupied cells drop ties as well. Allow a fully silent reply. A continuous hold across two downbeats without a new call can reserve the next bar for the player. A release followed by an early pickup breaks that hold. Manual fills, scheduled answers, incoming slide safety and pattern capacity have priority. The readout counts removed occupied cells in the current reply, or the written row on a sustained hold. A shortened gate by itself does not count.

No outside service receives the performance. The local policy uses short-lived rhythm masks, current key state and the existing eight-call memory. See [the listening and timing notes](../phase-3-56.md).
