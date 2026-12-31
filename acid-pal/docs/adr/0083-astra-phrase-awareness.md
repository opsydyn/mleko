# ADR 0083 · Listen across the downbeat in Astra 6.4

## Why

In a 72-bar Mac rehearsal, each of 18 four-key calls started near the end
of one bar and continued into the next. Astra 6.3 answered the first key
while the musician was still playing, then answered the rest separately.
Moving the first attack by one sixteenth could change how many calls Astra
heard. The cause was closing every input bar as a completed call.

## Decision

Use a bounded pickup in Direct with Space (routes 4, 6 and 8, including
**Jam with Astra**). The player still hears their own notes on the render
clock. The conductor reads the swung input grid.

1. If the only attacks in a bar fall in its final two sixteenths, save
   those hits and give the next bar to the player. Commit a real rest
   through the usual checks so Live Evolve cannot fill the gap. A manual
   fill, a queued answer, an unsafe slide landing or a full bank can veto
   this rest. Only a successful rest carries the pickup forward.
2. Join the next bar when the first new attack is within six sixteenths
   of the previous attack and all attacks fit a 16-step phrase. Six steps
   allows a beat with syncopation. Rebuild gates, ties and overlaps from
   original hit timestamps on the existing swung clock. Start the joined
   phrase at its first attack. The end of the window bounds the final gate.
3. Learn and answer the joined line once. The completion bar labels a
   learned motif. Pitch, accent and articulation follow phrase order.
   Place the reply against the actual continuation bar, preserving Space
   and the conductor's view of the player's rhythm.
4. A longer gap or an overlong line makes the new bar independent. Silence
   expires the pickup. A second consecutive late stab gets a response of
   its own so a repeated offbeat cannot silence the instrument indefinitely.
   Forget, disarm and input loss discard pending fragments.
5. If an attack for the next downbeat is already present when a completed
   call closes, yield that turn, even on the last playable bar. Never
   queue the interrupted reply. Inputs after the downbeat cannot rewrite
   an already committed bar.

Normal completed calls still receive next-bar answers. Exchange and
Direct without Space retain their previous behaviour. This rule does not
infer arbitrary multi-bar phrases. It uses fixed storage, performs no
inference or I/O in the callback, and leaves the synth and take format
alone. Replay reads the performed rows. Acid Man uses the existing live
listening and answering states, subject to the existing breakdown and
tension cues.

## Verification

Run the [Mac listening exercise](../phase-3-61.md#try-a-pickup) and the
Direct, allocation and WebAssembly tests. Repeat all 72 bars of Countercurrent
in projection at 512 and 256 frames. Save the take and Core Audio report
for each. Compare actual attacks, continuation rests, accent placement
and callback counters independently. A clean counter cannot establish
how the duet felt to a player.
