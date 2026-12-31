# ADR 0084 · Share a motif with Astra 6.5

## The musical decision

Astra can learn something from the way a musician answers her. Suppose a
player opens with A S D F. Astra replies. The player keeps her opening but
lands on G. When the player later brings A S D F back, Astra can carry
the G into her new reply, even if the personality has changed.

Enable this in **Jam with Astra** and its equivalent Direct + Space +
Memory + Develop route (8). All other routes keep their existing behaviour.
The player still owns the source phrase. A shared ending only affects live
Direct replies. It never rewrites the score, favourites, repertoire or a
previous take.

## Listening window

- Only a Direct reply that passed Space, manual cue, slide and pattern-bank
  checks can invite a change. Remember the actual surviving attacks in
  playback order. The player gets the bar following that reply. A late
  [pickup](0083-astra-phrase-awareness.md) can start during the reply and
  resolve in the following bar. Playing a full line over the reply, silence
  through the opportunity or losing input cancels the invitation.
- Look for four to six attacks with at least two different pitches before
  the ending. Both the initiating call and Astra's answer must qualify.
  The player's answer must match the heard attack count, opening intervals
  under a single transposition and rhythm within one swung cell of each
  relative onset. A different starting offset is fine. The final pitch
  must change relative to that transposition.
- An exact echo or the return of an already known human line earns no new
  shared edit. This prevents an exchange from automatically teaching its
  own inverse. Only performed human calls vote in the existing motif memory.
  A repeated call can still ask for its own shared ending.

## Returning the edit

Track the source attack that supplied the reply's last note. The next
matching human call can move in time or key. Let the current personality
generate and Space trim the new answer first. Apply the signed pitch
change to the last surviving instance of that source attack. This can be
earlier than the final note when the new voice adds a pickup or an echo.
Keep timing, articulation, register changes and every other attack intact.
Skip the edit if Space removed its source or the result would fall outside
MIDI 12–96. All cue, capacity and slide checks still apply.

Keep four distinct associations in the armed session, most recently edited
first. A revision replaces the earlier change relative to the unedited
note. A recognised revision with no remaining difference releases that slot.
A fifth idea evicts the oldest edit. Forget, disarm, route reset and the end
of the session clear this state. Saving a take preserves the performed
notes, without carrying the learning state into another jam.

## Real-time and display contract

Rust uses fixed arrays and the existing audio frame clock. The 90-value
native and WebAssembly snapshot uses the two previously unused positions
30 and 31 for the latest accepted edit bar and the edit bar used by the
current committed reply. Both are one-based with zero for none. The
existing memory strip and compact MIDI status show these values. A normal
reply remains role 2 so Acid Man still answers. There is no new control,
model call, callback allocation or take format.

## Verification

Try the [six-bar exercise](../phase-3-61.md#share-an-ending). Test a
five-note Psychedelic response against the actual generated row. Also
check exact echoes, transposition, pickups, a changed opening, mismatched
timing, a manual fill, late input, overflow, Forget, revisions, eviction,
range limits and replay across block sizes. Compare the native and
WebAssembly fixtures, then run the Mac's full 72 bars with projection at
512 and 256 frames. Inspect the recorded notes as well as the timing report.
