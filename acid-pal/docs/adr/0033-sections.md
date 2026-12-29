# ADR 0033 — Sections and automation in a single-voice arrangement

## Timeline

An optional sorted list of inclusive, one-based named spans lives in the score. Preserve the existing version and omit the field when the list is empty. This keeps previous unlabelled documents stable. Readers predating this change reject scores with the new field. Store names separately from the bank because two repetitions of the same pattern can play different musical roles.

Rust checks the expected revision and lock, edits a separate document and validates the whole candidate including slides through the loop seam. Relabelling requires the exact span. Adjacent spans can share a name and a bank slot. Every duplication copies the complete ordered bar records and shifts the later labels. Insertion inherits the selected downbeat settings and extends its section when present. Deletion removes the label for a section reduced to zero bars. A replacement order repeats or clips the old timeline at the same boundaries as its automation. Clip exports intersect and rebase the labels.

The CLI and Chain Studio merge named downbeats into the type 0 MIDI file as marker meta events. Derive their ticks from the bar grid, including repeated passes and silent tails. The audio plan and external MIDI stream have no marker handling.

## Phrase files

Use a versioned JSON array of downbeat points. A point has the five slots used by the recorded voice controls. A null value means to preserve the destination lane. Validate the mask across every point, require at least one active lane and cap length at 256 bars. Cutoff and decay are whole Hz and milliseconds. Read a take through the existing [downbeat projection](0032-punch.md). Between-beat gestures still belong to the take.

A paste applies a repeated prefix from the beginning of the phrase. The destination length is authoritative. Leave every other control, pattern reference, note and label intact. Only the local editor stores the phrase clipboard. Import validates the file before replacing this clipboard and leaves the edit history in place.

Enable the JSON reader's round-trip float parser in the base crate. During a standalone CLI test a ramp value written as `0.9119999999999999` came back as `0.912`. Those decimals encode adjacent binary64 targets. The studio already used round-trip parsing. The CLI must preserve the same values when reading both scores and phrases.

## Export

The project has one nonlinear synth voice with continuous filter, envelope and slide history. To enable section-level mixing, split its output in time. Running each section in isolation would reset the voice. Use the same Rust engine twice from the beginning, once for the reference and once to stream the split. Use absolute frame boundaries from the score clock, clipped to the actual recorded duration. Generate a part for each unmarked gap. Use four-bar groups when the entire arrangement lacks labels.

For the first two milliseconds after each boundary, allocate a rising half-cosine share of each signed 24-bit sample to the incoming file. Subtract that integer from the master sample to obtain the outgoing contribution. Store the short incoming segment until the outgoing file is padded and closed. This preserves an exact sum even for negative values, odd frame counts, block boundaries and a short final section. Do not normalize the files.

Process one compressed stem at a time with fixed-size silence and PCM chunks. Limit the combined uncompressed WAV size including the reference to 512 MiB. The browser retains the final archive for download. The export worker runs with live playback stopped. Neither the live worklet nor the Rust callback handles names, parsing, compression or downloads.

## Timing

Keep scheduling tests separate from functional and offline comparisons. Retain the interval from one callback start to the next in a preallocated vector. After deactivation, pair each long interval with the wall cost of its preceding fill. Report the total count after an on-time fill and the eight longest intervals. Time outside the fill can include JACK, the scheduler, virtualization and measurement overhead. These observations cannot assign a cause to an individual xrun.
