# ADR 0075 — Develop a motif and keep its performance

Accepted for 3.58.

## Phrase decisions

Direct + Memory retains its original behaviour. The operator can enable Develop before arming the input, with or without Space. MIDI modes 7 and 8 make this choice explicit. The conductor stores one next variation per remembered human figure. A successful launch advances Literal → Echo → Glide → Octave → Literal. A different favourite has its own place in this cycle. Every transformation reads the original swung row, preserving the opening pitches and rhythm. Astra cannot vote for its own material.

Echo tries up to two delayed attacks in rests after the opening. A full bar can retrigger the previous pitch at the end instead. Glide places an approach and a landing inside the bar or revoices the existing final slide. Octave changes the register of part or all of the tail within the instrument range. The current personality chooses the detail of the attack, interval direction, gate and accent. Dense figures may need a change to the slide out of the second attack. The shared reservation, capacity and slide checks still apply. Human input, fills and written gaps take priority. A skipped opportunity leaves the variation pending.

The audio path uses fixed arrays. Three additional fields report whether development is enabled, which variation is playing and how many changed returns have sounded. The previous memory fields distinguish a literal return from idle. Disarming and Forget clear the learned figures. The take stores the resulting music and control events. No MIDI device identifier, model session or new take schema is needed.

## Versions

Keep Bar adds a displayed one-based bar number to an editor set, up to 16 unique marks. On Stop, omit any incomplete bar with a warning. Keep In–Out captures an inclusive range from an available take. The editor sends one atomic batch with the current head and journal tip. Rust checks the score, session, active take and sample boundary of every range. Invalid batches roll back to the preceding verified bundle. A replayed operation cannot be extended with fresh changes.

A Moment is a version whose parent is the working song. Each marker has its own ID, original range and source record, including after Restore. A consecutive mark can omit the document only when the preceding record is a Moment from the same actor and head. Resolve the shared session through this contiguous sequence. A new take supplies a new document. The journal tip advances while the working head stays put. Proposals remain pending and votes do not change. Save History exports all branches. Restoring a favourite explicitly creates a new head with the saved recording. Earlier readers without the Moment action need an upgrade to open histories containing it.

## Audition

Use complete version IDs for selection. B is initially the latest favourite, A the latest other favourite with the same tempo and number of bars, or B's backing score. Selecting a favourite as B in History routes comparison to the performance player. Set A pins a particular favourite. A separate score comparison cannot stand in for two recordings of the same score.

A worker renders each take from its start to recover the actual oscillator, slide, envelope and filter state plus both voices and mixer movements. Only the selected frames enter the playback buffers. Keep the original float samples except for 2 ms edge tapers. The two buffers share a playback clock and the existing 8 ms switch fade. Equal musical lengths can differ by one frame at fractional bar boundaries. Align that frame at the silent end. Reject larger mismatches and different sample rates. Limit each side to 8,388,608 frames. Playback never creates an approval receipt. Stop restores the working view.
