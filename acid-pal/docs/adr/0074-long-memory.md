# ADR 0074 — Keep live motif memory on the sample clock

Accepted for Phase 3.57.

## Timing

Web Audio and the Rust transport can disagree after a discontinuity. Previously an input arriving after a graph jump inherited that jump even if the player struck the note before it. That could change which side of a swing midpoint received the attack. Jumping the song in response to an output counter would also change the score and recorded take.

The worklet now retains the start frame of each of the last 16 contiguous graph runs and the corresponding count of rendered samples. Two fixed arrays are allocated when the processor is created. Each block advances the count once, even for odd block lengths. A delayed input uses the most recent matching run. A timestamp in a forward gap lands on the shared musical boundary. An overlap resolves to the newer run. Timestamps older than the retained history map to the beginning of the performance, where ordinary stale-event checks apply. Releases still reach the direct voice. The monitor sounds on receipt as before. The new mapping affects the quantised call, never the transport or previously rendered PCM.

Report graph discontinuities and their forward and backward distances separately from browser underrun counts. These are changes of coordinate, not measurements of audible loss. If the graph clock is unavailable use the current Rust position and leave these metrics unknown.

A new browser underrun or a late status report temporarily halves the maximum frequency of routine full-panel redraws. The late thresholds are 150 ms in normal mode and 250 ms in Eco. Restore the usual cadence after 2.5 seconds without another signal. Keep status polling, the step cursor, new bars, operator changes and final updates independent. Peak accumulation spans the deferred redraw. The timing export counts the status samples under this policy. A display delay alone contributes zero underruns.

## Musical decision

Direct can opt into Memory with or without Space. Only completed human calls are eligible. A figure needs three attacks on at least two pitches. Match the same sixteenth positions and signed intervals under one transposition. Dynamics, note lengths and slides can change between statements. Store the original row so its articulations return intact. Keep 16 candidates per input session and evict the least supported, oldest last-played candidate first. Two statements qualify a favourite. Most statements wins, with the earliest source breaking ties. The existing eight-call response style remains independent.

At a phrase opening from bar 9 onwards, leave at least four bars since the last matching call and eight bars between returns. A four-bar opening on the way out of a breakdown can also qualify. Protect written downbeat rests and never quote in a breakdown or listening phase. Fresh calls, pickups, held notes, manual fills, reserved replies, slide safety and pattern capacity take precedence. A failed attempt is skipped. Only a placed quote increments the return counter. An unexpected new attack after the decision can still overlap the quote.

The five snapshot fields report enabled, source bar, supporting calls, currently quoted source and return count. Only the resulting musical decisions and ordinary performance events go into a take. Forget clears both memories and held keys in place. Disarming, disconnecting and ending the pass discard the live state. No model or network access is involved. Existing modes, the take format, history approval and the native Mac UI are unchanged.
