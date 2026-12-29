# ADR 0077 — Let remembered motifs take different roles

Accepted for 3.60.

## Rebuild the repertoire from evidence

Keep the portable journal and recording formats from [ADR 0076](0076-saved-motifs.md). Rank playable favourite versions with positive support by net wins, then wins, then the latest winning decision. Keep up to four distinct figures. Compare the attack grid and signed intervals using the same Rust predicate as live input. Moving a phrase up an octave, changing gates or re-accenting it cannot fill a second slot. The strongest version keeps its performed articulation and its own vote count. Withdrawing a choice can bring the next eligible version into the set.

The optional reviewer filter applies to current decisions before ranking. The CLI, history viewer and read-only jam context expose `motifs` in rank order. `favourite` remains the first entry or null. Each entry carries the original version, decision, reviewer, performed bar, steps, wins and losses. `memory.repertoire` continues to describe arrangement decisions. A preference cannot authorise an edit or supply an approval ID. No new MCP tool or recording access is needed.

## Separate listening from playing

Use Memory is off on opening a song. With two or more distinct winners the studio offers Repertoire and Lead Only. A single choice or Lead Only uses the original single-figure timing and variation rules. A lone unreviewed moment still requires explicit opt-in and earns no vote. Load Pick borrows the source list for this session. It leaves the destination history, score and proposals alone. Reopening a project drops the borrowed list.

Arming Direct + Memory sends at most 68 unsigned 16-bit words. For a set of N, the editor packs N rows of 16 steps followed by N source bars. The processor checks the shape, then Rust decodes and validates the entire set before installing it into fixed storage. Historical bar labels can coincide across takes. Rank identifies the slot. No history lookup, sorting, file access, heap allocation or locking is needed on a downbeat. Snapshot words 86–89 report count, selected slot, role and partner. Slots are one-based with zero for absent. Role codes 0–5 denote idle, call, answer, breakdown, peak and return. The last selected slot remains visible while idle. The highlight follows a sounding quote only.

## Leave the player room

The local conductor listens first. At an eligible four-bar boundary the lead asks a question and the runner-up can answer one bar later. Check for a following written entrance and capacity to record both rows before asking. The invitation expires on the next downbeat, even if a held note, pickup, live call, reserved answer or fill intervenes. Never catch up with a late response. Variation state advances only on an actual launch. A second matching human statement takes over from the entire set. Forget and disconnect release it without withdrawing a choice.

Use the conductor's actual breakdown and recall decisions and the current Peak Time target. The last two slots of a full set split by musical activity. Each attack scores two, plus one each for an accent and a slide. The lighter row supplies a two-attack fragment with shortened releases, conserving a short internal glide. The busier row owns the peak. On equal scores the third slot gets the breakdown and the fourth gets the peak. With three figures the third supplies the fragment and the busier of the first two takes the peak. A duo divides both duties between its leads. A return after a breakdown brings back the full original lead. Fragments and literal homecomings leave the development cycles in place.

The scripted demo picks carry the actor `demo` in a separate history. A rendered comparison demonstrates the conductor's choices. Assessment of the music still belongs to the listener.
