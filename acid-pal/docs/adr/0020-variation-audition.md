# ADR 0020 — Seeded variations and human review

Accepted for Phase 2. [ADR 0018](0018-rust-reference.md) governs the Rust reference. [ADR 0019](0019-musical-branches.md) governs the journal and whole-pattern merge.

## Keep the musical decisions in Rust

The native `vary` command and the browser use the same score transform. For each stored pattern, draw four consecutive arrays of sixteen SplitMix64 ranks in octave, accent, slide and gate order. Draw even for rests and disabled controls. This keeps the pitch choices stable when auditioning a different accent amount at the same seed.

Rank eligible positions within each lane and take the requested proportion, rounded to the nearest whole edit. Zero turns off a lane. A positive amount chooses at least one eligible edit if possible. These are editing amounts. The instrument patch stays fixed.

* Preserve the rhythm, pitch classes and pitch of the first attack. Nominate at most one other note per beat for a one-octave move. Prefer the 24–72 MIDI range and leave notes above 84 alone.
* Toggle accent flags on attacks. Only toggle a slide if the next non-tie cell in the same pattern is a note. Preserve links out of the pattern.
* Resolve slides before choosing gates. On notes that actually release, change short gates to 9/12 or longer gates to 4/12. This lane depends on the eligible releases after slide edits.

A batch uses the displayed seed and the next two integers on separate forks from the same main revision. Omit unchanged and duplicate results within the batch. Give reused names a suffix. Run the transaction on a private replay. Only a successful result replaces the current project.

## Review the music that would be merged

The panel compiles a separate Rust module with the `variations` feature. A worker replays the original UTF-8 score and numbered journal records as strings. The native JSON reader preserves 64-bit seeds. Review prepares the actual merge on a disposable replay, leaving the returned journal unchanged. The player shows A as main and B as the result, including independent edits already on main. When a merge fails, B can still play the isolated source. Approval is unavailable. Locked scores remain read-only.

Approve arms the selection locally. Merge submits the reviewed source and target revisions to Rust. Changing branch or generator settings clears approval. Undo and Redo append restores. The app never restores an approval from a file. The saved ZIP contains a copy of the native project, the selection and generator settings, ordinary scores, a semantic diff and the matched audio. Only the base and journal determine the music. The browser works on its own copy and never updates a checkout or the original ZIP.

## Timing and scope

Render full mono buffers off the audio thread with the existing Evolution voice at 48 kHz in 128-frame blocks. Repeat one- and two-bar scores twice to include the wrap. Longer scores play once per buffer. Limit auditions to 120 seconds, history to 512 operations and base plus journal to 1 MiB. Reject silent comparisons. Each side gets one fixed gain from the existing gated loudness estimator. Aim for −22 LUFS and lower both targets together if either would have less than 1.5 dB of sample headroom.

Start both looping sources at the same Web Audio time and offset. Change sides with an 8 ms linear crossfade. A new pair joins the frame the old pair will reach at the scheduled change. The display follows the compiled swing boundaries. Cue and Stop explicitly change the playhead. The screen's sloped lines describe slide links. Gate readouts show the stored fractions, including dormant gates under slides.

See the [listening and test guide](../phase-2-variations.md). These checks cover offline synthesis, scheduling and file compatibility. Live output reliability at 512 frames or less, device timing, physical hardware and listening approval remain open. Networked agents, MCP and device adapters are outside this slice.
