# ADR 0022 — Render device MIDI from the audition plan

Accepted for Phase 2.4. Extends [MIDI scheduling](0003-midi-scheduling.md) and [local review](0021-local-mcp.md).

## One musical clock

Rust compiles a validated route and the existing finite `Plan` into packets. Each packet carries a musical tick, an absolute frame and a nanosecond offset. The JACK sender uses frames, the portable sender uses offsets, and the Standard MIDI File writer uses ticks directly. The file is type 0, with a single track, 4,800 ticks per quarter, 4/4, tempo rounded to the nearest microsecond per quarter and an end marker at the full bar boundary. This retains swing, short gates and trailing silence across sample rates. Real-time transport bytes stay out of files.

Keep the Phase 1 ordering of simultaneous note events. A changed pitch under a slide begins before the old key is released. A same-pitch slide holds the key. Drum profiles emit one named hit per fresh envelope attack and ignore legato destinations. A hit lasts 300 ticks, shorter than the shortest permitted step. A drum track follows the bass rhythm. It has no independent pattern generator.

## Explicit destinations

The [Roland charts](../research/phase-0.md#midi-reception-from-official-charts) set the available routes and suggested channels. A user chooses the destination by exact port name and the profile separately. Generic output needs an explicit channel. Rhythm needs an explicit instrument. Only the S-1 route accepts control automation. Its four CCs map normalized dial travel, with no claim that two instruments have the same cutoff, envelope shape or accent response. Sample at straight clock ticks independently of clock transmission. Suppress unchanged values. At the same tick, clock and note events precede CCs so automation never queues in front of a note.

Prepare the whole sequence before playback. Each backend tracks only successful note and transport writes, including both held pitches during a partial slide. On interruption or a failed write it attempts explicit note-offs and sends Stop if it sent Start. JACK checks for a lost destination outside the callback. A reconnect needs fresh human selection and a new start. Physical cable loss can prevent cleanup or go undetected by a driver.

## Review stays local

The offline worker produces generic channel 1 MIDI from the same plan as each full audition. The ZIP pairs MIDI and WAV with each exact score, including the source in a conflicted review. On reload the worker replays the journal and regenerates both outputs. It ignores imported performance files. MIDI carries the notes and their articulation. Loudness matching, oscillator timbre and filter history live in the WAV.

No new dependency, browser device permission or MCP operation is required. Sending to an instrument stays an explicit native CLI action. A candidate export carries no merge authority. See the [operator guide and measurements](../phase-2-midi.md).
