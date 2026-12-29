# 0070 · Follow the player on the swung song clock

The player chooses three styles in Effect Knobs. From, Via and To come from the four existing profiles. Neighbouring choices must differ. A verified pending evolution proposal also exposes its three styles in the rehearsal impact. Use Route copies only those choices into the local panel. It leaves the backing, transport, pending proposal, head and tip untouched. The player must arm Live Evolve during an unlocked Play or Rec pass. The ordinary conductor, take replay, punch and latched patterns cannot take control at the same time.

## When the music changes

The first phrase keeps its written notes. At each subsequent four-bar boundary the Rust conductor selects a direction from explicit knob motion, the weighted attacks, slides and accents in actually played calls, the backing and recent phrase pressure. Arming in the middle of the song uses its existing grid. Arming just before the first sample of a new bar excludes the previous bar. The first partial phrase can steer the next turn. Only complete phrases count towards saturation.

A rising cutoff of half an octave carries three votes. Decay uses the same threshold with one vote. Resonance uses 0.08 and envelope modulation and accent use 0.12. Falling movements have equal negative weight. Reset preserves the last completed gesture on each released lane for that phrase. An upward total of two or more pushes toward the next style. A downward total of two or more begins a breakdown. Busy manual fills or played replies encourage a retreat, lighter calls invite a lift. A long peak eventually makes room for the hook. The phrase after a breakdown is reserved for recall. The conductor never uses its own generated notes or knob guidance as evidence of the player's intent.

For a handover, both voices interpret the same row. The new voice enters through the end of each bar. Both sides respect slide and tie boundaries. Control curves progress on the 64 swung sixteenths in a phrase. The progress percentage reports elapsed steps. Held knobs always win. High held resonance also tempers guided cutoff, and closing cutoff softens guided accent.

The first eligible sounding bar establishes a one-bar hook. A manual fill or a played reply with a downbeat note and no outgoing slide replaces it. The next eligible response can use its pitches. Recall restores the actual stored row, including articulation. Written rests on the downbeat, live calls, reserved replies, unsafe joins and recording capacity can prevent an automatic substitution. A slide into a missing destination is suppressed. Blank backing bars remain blank.

## Timing and ownership

The audio path uses fixed arrays, shared gesture functions and a preallocated take bank. No model inference, network request, heap allocation or journal operation runs in the Rust callback. At most 27 queued bars and eight newly submitted bars must fit before a reply is accepted. During recording a generated pattern can only use an unreserved slot or an existing match. If none fits, the original line plays with continued dial guidance. A take stores the resulting rows and frame-stamped movements for ordinary replay without rerunning the policy. The score stays unchanged.

A manual Fill clears future queued replies, takes one bar and keeps evolution armed. Cut Queue ends guidance and removes future replies while letting the sounding row finish. Latch, Chain and Cancel return control to the player. The UI gets current route, decision, progress and source through the existing worklet telemetry. Only a new generated bar needs its 16 step words sent to the display. The UI clock has no say in note scheduling.

This decision covers Rust, WebAssembly and web Effect Knobs. The local policy responds to the instrument's controls and note events. Microphone analysis, direct external MIDI input, model audio streaming, native Mac work and physical device validation remain outside this step.
