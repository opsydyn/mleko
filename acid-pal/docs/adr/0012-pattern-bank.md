# ADR 0012 — Launch saved patterns on the audio clock

Accepted for Pressure Steps. The working bar is slot zero. Eight named slots hold independent copies of sixteen cells. The running order is a bounded list of up to sixteen one-based slot numbers. Repeated numbers refer to the same pattern. Copy an order into the transport only after validating the entire list. Reject empty, oversized and out-of-range orders. Each edit addresses the displayed slot explicitly, even when the audio clock has already passed a downbeat.

A launch while stopped cues the first bar. During playback the last valid launch replaces the pending destination. The Rust scheduler changes order at the exact wrap, including inside a worklet quantum. It keeps counting absolute ticks in the original 142 BPM timeline. It retains oscillator phase, filter, accent, envelope and gate state, and holds the entry bar's panel across the sequence. Live knobs override that panel. The two-bar comparison cache stays off for editable sequences.

For a slide across a bar line, including a tied slide, check the destination when the outgoing gate would close. Hold for a note, release for a rest. A still later launch can change that note to a rest, which closes the gate at the downbeat. A gate that has already closed stays closed until a fresh attack. A poll of the UI never triggers a musical event.

The Rust grid tests exercise 1,024 wraps, late changes on both sides of gate-off, validation and replacement. The Wasm test compares a repeating scratch pattern and the same cells launched across slots sample for sample. The allocation test exercises actual render blocks across chained bars.

## Persistence and interchange

The Effect Knobs panel starts with four Pressure patterns and four free slots. A scratch copy stays separate until the user chooses a pad. Named edits and completed chains persist locally. Copy captures the source when armed. A second tap confirms overwriting a named slot. If the overwritten slot is audible, preserve the outgoing cells through this bar. The editable bank is versioned and includes the original Pressure bar for per-step reset. Validate the full file before offering to replace the bank. Storage failure leaves the session playable with manual bank download.

The bank keeps latent gate, pitch and flags, even on muted steps. Native score export expands the selected order into standalone bars at the entry panel with any manual overrides. Cutoff and decay round to the score's integer Hz and ms. Orphan ties export as rests and slides into silence export as ordinary gated notes. Resolve the same outgoing slide separately for every occurrence. This leaves the editable data unchanged.

The export worker passes at most 32 KiB of score JSON into a fresh Wasm instance. The Rust score parser validates it before constructing the plan. The worklet never parses a file. Both WAVs use one finite timeline, including the normal final release and five millisecond fade. Live loops continue through that boundary. The worker applies one gain per completed pass, with a shared loudness target of −22 LUFS or lower if needed for headroom.
