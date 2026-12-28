# Mleko compiler and signal routing

## Carbon Trace

[Longplay](Longplay.mleko) implements the long-form Trace path in the standalone Carbon players. Existing gesture syntax is unchanged.

Inside a Carbon score, `gesture(destination, beat, value, curve)` assigns an absolute beat on the score master’s source grid. The Port binding carries a live message to a destination. Trace records the resulting normalized value, so playback works with no controller connected. Controller and gesture rules may coexist on a destination.

```mleko
    control(ring.morph, by: cc(1, 19))
    gesture(ring.morph, 0beat, 0, smooth)
    gesture(ring.morph, 4beat, 0.86, hold)
    gesture(ring.morph, 6beat, 0.86, release)
```

The example fades into a new form, holds it for two beats and returns ownership to the score on beat six. A point’s curve governs its interval to the right.

| Field | Accepted values |
| --- | --- |
| Destination | `mix.position`, `mix.volume`, `vocals`, `drums`, `sub` or `harmony` qualified by a declared deck name, or any of the eleven Stage destinations below |
| Beat | A decimal from `0beat` through `1000000beat`, including fractional beats |
| Value | A unitless decimal between 0 and 1 inclusive |
| Curve | `linear` interpolates, `smooth` uses cubic smoothstep, `hold` retains a constant value, `release` yields to the underlying signal |

Before the first point and after a release, a lane is inactive. A release supplies the preceding curve’s endpoint and yields on its own beat. An ordinary final point stays active. Multiple destinations can share a beat. Two points on the same destination at one beat are a compiler error. Source order is unrestricted. A stem lane needs a stem bank. Buttons and tempo or pitch changes are outside this language feature.

### Runtime and editing

The entry point `mleko_carbon_trace_compile` validates the typed score in Blood. Its separate gesture table stores a lane, a curve and two pairs of byte offsets per point. Lanes 0–1 address balance and trim, 2–9 address deck stem gains and 10–20 match the visual target order. Curve IDs 0–3 correspond to linear, smooth, hold and release. The original fixed-record ABI remains available for legacy clients.

The [adapter](src/carbon-core.mjs) converts validated decimal spans to binary64 with a single rounding, rejects duplicate coordinates, preserves source order in the frozen `plan.gestures` and creates a sorted index for each destination. Rounded-underflow values are rejected. Numeric serialization expands tiny exponents back into decimals. `carbonSyntax(source).setGestures(points)` retains unchanged token spellings, comments and line endings. Undo uses full score snapshots with a size budget.

The standalone file limit is 64 MiB of UTF-8 including any BOM. The CLI recognizes the same typed Deck entry point and applies that budget only to standalone Carbon scores. Other limits on the base mix cycle and other statements are unchanged. The editor uses a compact representation above 65,536 code units.

The host locates the active page on each lane by binary search. A page contains up to 128 points plus the next interpolation endpoint. It is reused until a seek, a page crossing or a plan change. Blood searches and interpolates each page in `mleko_carbon_trace_frame`. The bridge exposes `core.gestureFrame(plan,beat)` with active destinations only. A preview has its own immutable index. Controllers use `mleko_carbon_trace_control` on the same base record.

The master grid supplies the beat for all live inputs, audio and visuals. The transport keeps 100 Hz clock rows and queues intermediate gain events for mix and stem points between adjacent rows, including across tiles. It anchors jumps, entries and releases one output sample before each change where space permits. Web Audio ramps between scheduled values. Smooth curves and visual output are still sampled. The mixer applies performance trim to both sends before the protected master. Scored stems keep their routing, adaptive decisions, sidechains, mutes and solos. Visual overrides are evaluated at the current display beat.

The recorder accepts normalized values after pickup, mapping and bypass checks, before monitor coalescing. Browser timestamps map to the live audio run with two seconds of retained clock history. Sorted capture pages accept reverse seeks. Free capture has no implicit quantization, point cap or simplification. Each target and beat pair keeps the latest value. A rest exceeding half a beat yields an outgoing hold. Keep replaces each touched interval, preserving other points and unrelated statements. In case of overflow, the previous score stays live and Parts exports separate scores with the original absolute beat positions. See [the standalone guide](README.md#record-a-performance).

## Carbon Port

Use `control` inside the score’s `carbon` block. Blood checks the source, resolves the destination and evaluates each input as a normalized value or button state. The browser owns device access and schedules actions on the same live transport as the panel.

```mleko
    control(mix.position, by: cc(1, 16))
    control(dawn.cue1, by: note(1, 36))
    control(ring.scatter, by: osc("/port/scatter"))
```

| Scope | Continuous | Button |
| --- | --- | --- |
| `mix` | `position`, `volume` | `play`, `auto`, `mute` |
| Either deck name | `vocals`, `drums`, `sub`, `harmony`, `speed`, `pitch` | `play`, `cue`, `loop`, `cue1` through `cue4`, `beatloop`, `pfl` |
| `silk` | `fold`, `width`, `opacity` | — |
| `ring` | `bend`, `twist`, `ripple`, `opacity`, `morph`, `scatter`, `abstract` | — |
| `backdrop` | `q13` | — |

The deck name follows the declared source. Scores with controls reserve `mix` for the mixer. As with the visual signals, `sub` addresses the bass stem. Stem gain requires a score with a stem bank. `cue` seeks the start, `loop` toggles track repeat and `beatloop` uses the saved beat length. Hot cues and beat loops require a reliable beat grid.

- `cc(channel, number)` and `note(channel, number)` accept integer channels 1–16 and numbers 0–127. The source kinds have distinct identities. `osc("/path")` requires a case-sensitive address of 2–64 ASCII bytes including the leading slash. Each slash-delimited segment contains letters, digits, underscores or hyphens.
- A score holds up to 48 assignments across 46 destinations. Each source is unique. One destination can take one MIDI source and one OSC path. The most recent live value wins. Independent button sources have independent release states.
- Continuous values clamp to 0–1. Speed spans ±8% and follows the effective tempo leader under lock. Pitch spans ±6 semitones. MIDI 64 and OSC 0.5 are exact centers. Note velocity is normalized like a CC for continuous destinations. Note Off becomes zero.
- Button mappings fire on the rising edge. A nonzero note velocity or CC/OSC value at least 0.5 counts as down. The host coalesces rapid continuous messages for the same destination over 16 ms, 60 ms for stem changes or 160 ms for speed and pitch. Assignment edits keep the transport queue alive. Live visual values temporarily replace `project` results.
- The panel uses `carbonSyntax(source).setControl(target, protocol, binding)` to write the applied source. A null binding removes only that protocol. Mapping changes go through the full compiler. A failed check leaves the previous score live.

### Control wire format

The compiled record includes an optional count at float64 slot 1119. Slots 1120 onward store four values per assignment in source order. The first is the zero-based destination index in `controlTargets(plan)`. The second selects CC (1), note (2) or OSC (3). For MIDI the final pair contains channel and number. For OSC it contains the UTF-8 start and exclusive end of the literal path, without quotes. The maximum record length is 1312 float64 slots. Scores without assignments retain earlier record lengths.

`mleko_carbon_control` returns the destination index, button flag and evaluated value. The JS bridge resolves names against the plan that received the event. Device discovery, pickup, trigger latches, throttling and the optional OSC bridge run outside WASM.

## Carbon Stage

A `project` statement in the `carbon` block binds a normalized performance signal to one visual control. The compiler checks both paths, the named arguments, depth and uniqueness. Use one statement per target. An output may feed more than one target. Depth is a decimal from 0 to 1 inclusive.

```mleko
    project(silk.width, by: dusk.harmony, depth: 0.9)
    project(ring.scatter, by: gesture.cue, depth: 1)
    project(ring.abstract, by: handoff.progress, depth: 0.6)
```

The example names `dawn` and `dusk` stand for the two declared deck names. A deck named `handoff` is ambiguous for the bass path and must be renamed before adding projections. Existing scores without projections stay valid.

| Source group | Fields | Meaning |
| --- | --- | --- |
| Each deck | `energy`, `bass`, `air`, `hit` | Measured energy, low band, high band and attack strength at the current source time |
| Each deck | `vocals`, `drums`, `sub`, `harmony` | Measured separated level times routed gain after stem decisions, solo, mute and ducking, before the deck fader. `sub` addresses the bass stem independently of the low band. |
| Each deck | `buildup`, `drop`, `breakdown` | Current section envelope on that deck |
| `mix` | `position`, `pull`, `scatter`, `flash` | Fader position and the effective score controls after reactions |
| `key` | `tension`, `change` | Handoff tension, or the largest active correction divided by the score limit with a minimum denominator of one semitone. A change to a confident output key generates a 900 ms pulse. |
| `handoff` | `progress`, `vocals`, `drums`, `bass`, `harmony` | Overall transition progress and the incoming stem weights, including reversed transitions |
| `gesture` | `fader`, `cue`, `loop`, `jog` | Retriggerable 550 ms pulses on manual movement, cue launch, loop toggle and a platter or waveform seek |

Deck inputs are silent when that deck is stopped. Missing stem separation or an inactive relay contributes zero. The meter and visual path sample audible rows outside the audio scheduler. The gesture envelope uses elapsed wall time to settle on a paused transport. Live gestures do not write score automation by themselves. Recorded automation lanes continue to drive the `mix` ports.

| Target | Response |
| --- | --- |
| `silk.fold`, `silk.width`, `silk.opacity` | Taffeta fabric fold, spread and light |
| `ring.bend`, `ring.twist`, `ring.ripple`, `ring.opacity` | Ice membrane shape and intensity. Opacity also controls the 3D figure. |
| `ring.morph`, `ring.scatter`, `ring.abstract` | Draw the current form toward Corona, launch the prism swarm, or increase abstraction. Section choreography supplies the underlying pose. A third shape blends over the current transition. |
| `backdrop.q13` | Light and sparkle intensity in the Stage compositor |

The player links `Moire.mleko`, `Ice.mleko`, `Taffeta.mleko` and `Midway.mleko` from its embedded archive. Their geometry and section logic are available offline. The Carbon editor edits the routes and their source signals. To author different entity definitions, edit the linked visual module in the kit and run `node tools/pack-carbon.mjs` to refresh the archive. Stage uses a software compositor and the Midway section cues. It does not evaluate the original MilkDrop composite shader.

### Native record

The optional projection extension begins at 1096 in a 1119-element Float64 Carbon record. A tag of 1 is followed by 11 pairs of one-based source identifier and depth in canonical target order. A zero identifier is disconnected. Earlier scores retain their shorter layouts.

`mleko_carbon_visual_frame` receives this checked record, 37 input readings and 11 output slots. For each connected target it clamps the input to the unit interval and multiplies by depth. The returned -1 sentinel means inherit from the visual instrument. An explicit depth of zero overrides the modulation while leaving the underlying section choreography in place. The function returns 11 on success and 0 on an invalid record. Output writes are atomic. The adapter exposes `engine.carbon.projectionTargets`, `projectionSources(plan)`, and `project(plan, signals)`.

## Carbon Take

[Take.mleko](Take.mleko) runs through the same typed Carbon compiler as Cue. The session container and the performance WAV are separate from the score. The player starts with a fresh, unrecorded session. Loading a score cannot arm the recorder, replace a stored session, change headphone routing or access a local audio path.

### Linked recording in Duplex

[Duplex.mleko](Duplex.mleko) uses the existing [typed gesture lanes](#carbon-trace). With **Link** enabled, **REC** records the protected stereo master and starts a gesture pass. **STOP** saves the recording and commits the pass to the applied score. The recorder can start while the decks are paused or already running. Paused time is part of the recording.

Two views of the performance serve different editing and playback needs.

- **Gestures → Replay** runs the current score from the decks. Each `gesture(...)` belongs to a master beat. The latest point at a repeated destination and beat wins, and the chosen snap grid applies.
- **Recorder → Play** streams the recorded stereo and drives the visual gesture lanes from the take’s own clock. Each pass through a loop can have a different performance. Later edits to the applied score leave the take’s source and captured movements intact. Audio already includes the live mix. Deck analysis and the recorded master beat feed the visual reconstruction, so the session does not store video frames or promise pixel-identical rendering.

The [recorder](src/carbon-recorder.mjs) receives signed 24-bit interleaved stereo from an AudioWorklet at the context rate. One frame contains six bytes, left then right. [Blood](engine/carbon_sync.blood) checks cumulative packet counts and produces the WAV header. A 44-byte RIFF header covers payloads for which `36 + 6 × frames` fits an unsigned 32-bit integer. Larger recordings use an 80-byte RF64 header with 64-bit RIFF size, data size and frame count in `ds64`. Both files use the `.wav` extension. Choose an RF64-capable editor for large exports.

The [clock adapter](src/carbon-sync.mjs) uses `mleko_sync_offset` to round each absolute audio timestamp once. The first delivered worklet frame defines frame zero. When the transport replans a seek or loop, the host replaces future clock anchors. On stop, the [take map](src/carbon-duplex.mjs) clips the scheduled clock to the actual recording and accounts for any changes in the device clock origin. Each correction starts a new stretch of delivered samples. A move inside a skipped clock interval lands on the preceding delivered sample. The native lookup uses pages of 512 anchors with a lookahead endpoint, including during backward seeks.

Playback reads PCM in half-second windows with about two seconds of lookahead. Both the audible clock and the Stage cursor use the same launch time and recorded sample rate. The reader evaluates the recorded score at the mapped beat, then applies the most recent performed value on each touched lane. This preserves sample positions across tempo changes, repeated beats and transport jumps. Display refresh and the controller’s timestamp resolution still bound what can be seen and measured.

### Live video clock

[Live.mleko](Live.mleko) uses Carbon's existing typed gesture lanes and stage patches. Live is a recording choice on the hardware strip. There is no new directive that can turn on a recorder or grant device access when loading a score.

The [Blood synchronizer](engine/carbon_sync.blood) exports two incremental operations. For N delivered sample frames and device rate R, `mleko_sync_ready(N,R,0)` releases floor(N × 60 / R) full pictures. A final flag of 1 includes any partial interval. `mleko_sync_live_frame(R,i,out)` returns the start sample floor(i × R / 60), rounded time in microseconds and the interval to the next rounded timestamp. Invalid indices, flags and unsafe integer ranges are rejected. STOP uses the same sealed clock as Cinema for the final audio boundary.

The [live reader](src/carbon-duplex.mjs) addresses clock changes on the absolute device timeline and reuses a two-row window of the native stage tape. The [worker](src/carbon-live.mjs) receives a frozen scene for each due picture. The ordered encoder callback must match the next expected presentation time. The muxer writes interleaved picture and stereo blocks during capture. At STOP the final URL becomes available only after the attachment, seek positions, segment length and duration have been sealed and the output file has closed successfully.

The v4 session is compatible with Cinema. A session stores the stage measurements and score for recovery without embedding another movie. The movie includes the applied score as a UTF-8 `Live.mleko` attachment. The source score and chronological controller log remain separately addressable in the session.

### Cinema video clock

[Cinema.mleko](Cinema.mleko) uses the same typed gesture lanes as Duplex. With **Link** on, **REC** also captures the stage inputs and both section maps. **STOP** fixes the recording’s audio length and captures the score after committing the pass. The [Cinema controller](src/carbon-cinema.js) renders the movie after recording, so the encoder can take longer than real time without losing frames to an encoding deadline. The captured stage measurements have their own cadence. A version 4 session retains those measurements for rendering and contains no video bitstream.

The [Blood clock](engine/carbon_sync.blood) exposes `mleko_sync_video_count` and `mleko_sync_video_frame`. The [WASM adapter](src/carbon-sync.mjs) provides `engine.sync.video(N, R)`, where N is the number of delivered stereo sample frames and R is the integer sample rate in Hz. The clock accepts positive N through 1,501,199,875,790,151 and R from 8,000 to 384,000. It rejects any duration whose rounded microsecond timestamp exceeds 2⁵³ − 1.

| Clock result | Definition |
| --- | --- |
| `count` | Number of pictures, `ceil(60 × N / R)` |
| `at(i).sample` | Sample used to evaluate the scene, `floor(i × R / 60)` |
| `at(i).us` | Presentation time in microseconds, `round(i × 1,000,000 / 60)` |
| `at(i).duration` | Next presentation time minus this one. For the final picture the endpoint is `round(N × 1,000,000 / R)`. |

Indices are integers from zero through `count − 1`. Blood uses 64-bit integer arithmetic and rounds each absolute endpoint separately. For example, 44,101 stereo frames at 44,100 Hz yield 61 pictures. The last starts at 1,000,000 µs and lasts 23 µs. At unusual rates a sub-microsecond tail can round to zero. The movie writer gives that last picture a minimum duration of 1 µs and keeps the original PCM length.

The [video exporter](src/carbon-film.mjs) renders a dedicated 1920 × 1080 stage at 60 fps using WebCodecs with VP9 or VP8. The [Matroska writer](src/carbon-matroska.mjs) pairs each picture with the original signed 24-bit stereo PCM from its start sample to the next picture’s start, exclusive. The last packet ends at N. Both tracks use microsecond timestamps. The movie includes the post-recording score as a UTF-8 `Cinema.mleko` attachment. Save the session as well to retain the exact gesture history, deck inputs and scene measurements for later rendering.

### Session format

A `.mleko-session` contains a 20-byte prefix, UTF-8 JSON metadata and contiguous binary attachments. The numeric prefix fields are unsigned 32-bit little-endian values.

| Offset | Field |
| --- | --- |
| 0–7 | ASCII `MLEKOSES` |
| 8–11 | Version 1, 2, 3 or 4 |
| 12–15 | Metadata length in bytes, up to 128 KiB |
| 16–19 | CRC32 of the metadata |

The [session codec](src/carbon-session.mjs) reads versions 1 through 4. For an unlinked session it writes version 1 with the score inline through 16,385 UTF-16 code units, or version 2 with the exact UTF-8 score bytes following the metadata. A linked take writes version 3 without a scene recording and version 4 with one. Earlier versions remain playable. Movie export needs a version 4 capture. Older readers limited to versions 1–3 cannot open a version 4 session. Each attached score or table has a `{size,crc}` descriptor. Sizes are byte counts. The binary bodies appear in the following order.

| Body | Meaning |
| --- | --- |
| `source` | Applied score, including edits made since the recording. Attached in versions 2–4. |
| `sync.source` | Score at the start of linked recording. A null descriptor reuses the applied score. On restore the field always contains the recorded text for a linked take. |
| `sync.anchors` | Master beat map for the recorded sample frames. Required in versions 3 and 4. |
| `sync.moves` | Optional chronological controller movements in versions 3 and 4. |
| `sync.cinema.score` | Post-recording score in version 4. The string `"source"` reuses the applied score and `"sync"` reuses the pre-recording score. A descriptor supplies separate UTF-8 bytes when the post-recording score differs from both. |
| `sync.cinema.rows` | Version 4 scene table, 192 bytes per measurement. |
| `sync.cinema.grids` | Version 4 section maps for decks A and B as a separate UTF-8 JSON attachment. |
| Deck A file, deck B file, completed take | Audio attachments in all versions. Null deck files select the bundled examples. Null entries consume no bytes. A linked session requires the take. |

Versions 3 and 4 bind `sync.frames` and `sync.sampleRate` to the actual WAV header. The anchor and movement tables use consecutive triples of little-endian binary64 values, 24 bytes per row.

- An anchor is `[frame, beat, jump]`. Frame zero comes first. Frames are strictly increasing integers through the optional endpoint at `frames`. Beats range from 0 to 1,000,000. A jump of 0 interpolates the preceding interval. A jump of 1 holds the previous beat until the discontinuity.
- A movement is `[frame, targetIndex, value]`. Integer frames are nondecreasing from zero through `frames - 1`. The lane index follows `core.gestureTargets(plan)` in the range 0–20. Values are finite and normalized to 0–1. Equal-frame events retain input order. For playback the last event on that lane at that frame takes effect. The beat editor’s snap grid does not quantize this table.

#### Version 4 scene data

The [scene reader](src/carbon-cinema.mjs) consumes 24 consecutive little-endian binary64 values per row. Column numbers start at zero. All numbers must be finite.

| Columns | Meaning and range |
| --- | --- |
| 0 | Integer stereo sample position in `[0, N)`. The first row starts at zero and positions increase strictly. |
| 1 | Leader beat from 0 to 1,000,000. |
| 2 | Integer flags from 0 to 31. Bits 0 and 1 mark A and B playing. Bit 2 enables reduced motion. Bit 3 selects the master beat for the leader. Bit 4 is reserved. |
| 3 | Section grid index, 0 for A or 1 for B. |
| 4 | Mix position from 0 to 1. |
| 5–8, 9–12 | A and B respectively. Each stores energy, bass, air and hit from 0 to 1. |
| 13–23 | Values from 0 to 1 or −1 for an omitted projection. The [projection order](src/carbon-core.mjs) is silk fold, width, opacity, then ring bend, twist, ripple, opacity, morph, scatter, abstract, then backdrop q13. |

The grids attachment contains exactly two `{duration,events}` objects in deck order. Each event has `{kind,time,end,confidence}`. Duration, time and end use beats from 0 to 1,000,000. Kinds are `flow`, `buildup`, `drop` and `breakdown`. Confidence ranges from 0 to 1. The JSON attachment has its own CRC32 and a 512 MiB limit. At 60 measurements per second the scene table needs about 39.6 MiB per hour.

For each picture the reader finds the latest measurement at or before the selected sample. It interpolates continuous values only when the next row keeps the same flags and leader and advances by less than 0.35 beat without reversing. Recorded gesture values override their corresponding measured controls at the mapped sample. A stalled display can leave gaps in the measurements, so movie frames can differ from what appeared on screen.

On restore, the codec checks the sizes, UTF-8, score compilation, checksums, WAV layout and table values before installation. CRC32 detects accidental damage. It provides no sender authentication or encryption.

### Storage and duration

Duplex supersedes Take’s 900-second and 256 MiB recording cutoffs and its 1 GiB session ceiling. At 48 kHz, stereo PCM requires 1,036,800,000 bytes per hour, plus the header. Each original deck file still has a 512 MiB session limit, and each individual score has a 64 MiB UTF-8 limit. Available storage, browser quotas, safe integer offsets, and memory for the clock, gesture tables and source analysis determine practical duration.

**Disk** indicates a temporary file in the browser’s origin-private file system. **Buffer** indicates a fallback of browser-managed Blob chunks. The worklet recycles a bounded pool of live buffers only after successful writes. A full queue or failed write stops the attempted recording with an error. The previous completed take remains available. The optional local session slot copies the session in bounded slices before replacing the saved record, so it remains readable after temporary audio files are released. Use **Export session** for a portable copy of the full performance. The WAV and score downloads each contain only their respective part.

### Clock and recall

The snapshot samples both playheads at one AudioContext instant. Each track retains source time, independent speed and tuning, and whole-file loop state. Cue pads and beat loops live in the score. A manual strike stores its phase override. A selected handoff stores the two arrival beats, landing flag and elapsed beats. To recover an overlap already in progress, the player asks Blood to rank candidates from the original start of the crossfade. It selects the saved pair and regenerates the stem schedule from the audio. Both decks are installed together, paused. Session state never contains executable code, precomputed gains, DSP memory or a reference to an external media URL.

## Carbon Cue

[Cue.mleko](Cue.mleko) stores musical positions on each declared Deck. They follow the recording's own beat map, including tempo changes. These statements are optional siblings of `lock`, `scene` and `relay` inside `carbon`.

```mleko
hotcue(dawn, pad: 1, at: 0beat)
hotcue(dawn, pad: 2, at: 15.5beat)
beatloop(dawn, at: 16beat, length: 4beat, enabled: true)
beatloop(dusk, at: 12beat, length: 0.5beat, enabled: false)
```

| Value | Blood type and constraint |
| --- | --- |
| First argument | Local Deck reference. Declaration order fixes the physical bank even when the leader changes. |
| `pad` | Integer 1 through 4, unique per deck. Removing the statement clears the pad. |
| `at` | Absolute beat 0 through 65536, including fractions. Beat zero is the grid origin. |
| `length` | 0.5, 1, 2, 4, 8 or 16 beats. One loop per deck. |
| `enabled` | Boolean. An inactive loop retains its anchor and size. |

The unit on a position or length is mandatory. The parser checks the complete score before publishing a new record. `cue(dawn.drop, at: 16beat)` still labels a section for matching. A hot cue launches a recording. The live editor rewrites the affected tokens or inserts or removes one statement. The usual draft, diagnostics, Apply and Save controls cover the new rules.

### Clock and sound

`mleko_carbon_capture_beat` floors the live position to the preceding beat, or half beat for a half-beat loop. An authored loop allows pre-roll, then repeats the half-open interval from `at` to `at + length`. `mleko_carbon_loop_beat` preserves fractional overshoot. The clock computes follower time from the leader's unwrapped increment, then applies each deck's loop independently and updates their relative phase. The inverse tempo map converts positions to seconds. Unreliable grids and regions outside the file bypass looping. The source survives file replacement.

A hot cue starts that deck immediately on the next prepared launch. It preserves the other deck's scheduled position and takes the new relative phase as the starting point for tempo lock. Manual playback holds automatic phrase jumps and predictive handoff during that run. Stop both and restart to re-acquire the score. A loop takes the same priority until released. The two live buttons show **PHR HOLD** and **XFR HOLD** when the respective armed rule is held. The recorded phrase and relay rules stay intact. Pressing a pad outside its active loop disables the loop and launches the pad in one graph replacement. Disabled loop length changes and pad storage leave queued PCM intact.

The clock schedules 100 rows per second. The stretch renderer uses 20 ms hops. Tuning and pitch-preserving grains read across hop boundaries. The renderer reflects window overhang at the cut for every source plane, then the native kernel blends the overlap. This keeps source audio past the cut out of the grain. Effects already in flight can still ring. Cueing has a scheduling lead and a fade, so it does not promise sample-accurate response to a physical button.

### Monitoring and record layout

The pre-fader tap combines the existing time-stretched reference and enabled timbre corrections before stem weights, deck automation or sends. Its voice envelope follows transport replacement and retirement. The protected stereo master feeds a separate meter branch before output selection. The phones mix has its own level and saturation guard, independent of main mute. Device settings and readings never enter the score.

When present, the optional tag is slot 1079. Two eight-double rows begin at 1080 and 1088. Each has four pad beats (−1 means empty), loop present, start, length and enabled. The maximum record is 1096 doubles. Smaller legacy score records remain valid. The compiler clears the extension tag when reusing a sufficiently large buffer for a shorter score.

## Carbon Conductor

[Conductor.mleko](Conductor.mleko) adds adaptive choices to a Counterpoint score. A single rule sets the decision interval, incoming fade, confidence threshold and bypass. Four more rules define the arrangement for each kind of section. They all live inside the same `carbon` block as the two decks' stem assignments and scenes.

```mleko
conduct(every: 2beat, fade: 0.5beat, confidence: 0.65, enabled: true)
arrange(flow, priority: 0, vocals: auto, drums: auto, bass: auto, harmony: auto)
arrange(buildup, priority: 0.8, vocals: auto, drums: focus, bass: rest, harmony: other)
arrange(breakdown, priority: 0.9, vocals: auto, drums: rest, bass: rest, harmony: auto)
arrange(drop, priority: 1, vocals: other, drums: focus, bass: focus, harmony: auto)
```

### Field types and timing

| Field | Meaning and bounds |
| --- | --- |
| `every` | Integer from 1 to 16 beats. Decisions anchor to nonnegative multiples on the lead deck's continuous grid. |
| `fade` | Incoming duration in beats from zero through `every`. Fractional durations are allowed. |
| `confidence` | Number from 0 through 1. Only detections meeting the threshold can take over. |
| `enabled` | Boolean. When false, written Counterpoint scenes resume at the current position. |
| First argument of `arrange` | Exactly one rule for each of `flow`, `buildup`, `breakdown`, `drop`. Rule order is free. |
| `priority` | Number from 0 through 1. Higher priority wins. Flow sets the minimum priority needed for an event to take over. |
| `vocals`, `drums`, `bass`, `harmony` | A source selector for each role, all four required in this order. |

The conductor requires a complete Counterpoint score. Both must be enabled for automatic routing. A single playing deck keeps its normal audition mix. The first decision also covers pickup audio. There is no preceding decision at beat zero, so the opening blend starts at the selected gains. Section changes wait until the next decision boundary. A brief event entirely between boundaries can be missed. Use a smaller interval for tighter response. The regular scene cycle stays available as a reference. An interval of three beats in a 16-beat cycle keeps advancing every three beats across cycle boundaries.

### Source selectors

| Selector | Behaviour |
| --- | --- |
| `auto` | Choose the most promising deck as part of a four-role combination. Rest the part if neither deck has enough signal. |
| `focus` | Follow the deck with the winning section, or the more active deck during flow. |
| `other` | Follow the opposite deck. |
| `scene` | Take this role's source from the written scene at the decision beat. |
| `both` | Use both sources at equal power. |
| `rest` | Close the role's dry gain. Echo tails and sound leaking into other parts can remain audible. |
| A declared deck name | Always take the matching role from that deck. `dawn` and `dusk` are the example's names. |

Selectors other than `auto` are instructions, even if the chosen stem is silent. Muting or soloing a part still applies. The six selector keywords are reserved as deck names in a Conductor score. Changing the leader changes the clock, independently of which recording has focus.

### How the choice is made

1. The audio pipeline estimates four stereo parts per recording. [The deck analyser](src/carbon-deck.mjs) supplies section markers from the file, with any score cues mapped to their source grid. No track tags, genre or network service enter the selection.
2. [The host](src/carbon-conductor.mjs) reads the two source positions at a decision boundary. It samples pre-routing envelopes over the upcoming interval, up to 192 readings per deck. Each deck contributes its section, confidence, four means and four peaks. This lookahead is possible because the local files have already been analysed. Pre-routing measurements let a previously silent role return.
3. [Blood](engine/carbon_conductor.blood) filters sections by confidence and priority. Ties use confidence, then measured activity, then the lead deck. In flow, greater activity wins. The activity comparison gives drums and bass 25% extra weight. The displayed confidence describes section detection, never a probability of a good mix.
4. The evaluator estimates the strength of each role after trim, gain, mute and solo. Drums use 65% peak and 35% mean. The other roles use 20% peak and 80% mean. If the stronger of the two estimates is below 0.008, an automatic role rests.
5. Blood scores up to 16 A/B combinations. Each automatic part scores its strength relative to the stronger candidate. Small bonuses favour a common drum and bass source, a vocal and accompaniment from different decks, use of both recordings, focus for rhythm and agreement with the underlying scene. Ties resolve deterministically. Fixed choices remain intact.
6. The native fade uses Counterpoint's equal-power curve and eased progress. It applies the choice before stem sidechains, metering and light intensity. Dry stem changes, including Timbre corrections, run on the same 100 Hz schedule as the musical clock. A zero fade switches at automation resolution. The original deck-wide effects and motion cues continue to follow both recordings.

On a fresh start, the mixer renders the first 160 ms of stem audio for both decks before it sets the shared playback timestamp. If projection takes longer than the usual 110 ms lead allows, it reserves 70 ms after rendering for the audio graph and automation. This can increase the time between pressing Play and hearing the first sound on a busy machine. For a live change the outgoing graph keeps playing during preparation. If the target is too close, the scheduler advances the start time and resamples freely running playheads. Explicit seeks and cues keep their positions. It retries the first projection at most once before committing both decks to a shared 8 ms crossfade.

The [clock](src/carbon-clock.mjs) retains up to 33 aligned beat positions. This covers two intervals at the maximum setting, including a follower that jumped during a phrase correction. A new seek projects any missing earlier positions from the current alignment. [The transport](src/carbon-locked.mjs) reuses the audio queue for changes to the selection rules, interval, fades or bypass. Live edits ramp over 14 ms before resuming scheduled automation. Changing the transport itself, loading a recording or switching the lead deck can restart the queue.

On a lead track loop the host retains up to 17 additional positions from the previous pass. The opening decision fades from the previous selection, starting at the file boundary even with a pickup. A pending final fade shortens to fit the remaining source time. If an unfinished change would have 20 ms or less, the existing selection holds to the boundary. A zero fade still changes immediately at control resolution. Wrapping the other track alone preserves the current decision until the next decision beat. This affects routing. A source recording with a discontinuous loop can still have an audible seam.

### Host interface

The 1,062-number native plan extends the earlier record at offset 1033. Five slots hold presence, enabled, interval, fade and confidence. Four rows follow in flow, buildup, breakdown and drop order. Each contains presence, priority and four selectors encoded as 0–7 for A, B, both, rest, auto, focus, other and scene. Earlier scores retain their original lengths.

`mleko_carbon_conduct` accepts a plan, anchor beat and 20 numbers of evidence. It returns section, focus deck, confidence, scene index and four source IDs. `mleko_carbon_conduct_frame` accepts the original eight stem levels and a decision containing four outgoing IDs, four incoming IDs and elapsed beats. It produces the same gain, light and weight layout as Counterpoint. [The adapter](src/carbon-core.mjs) exposes `conduct(plan, beat, evidence)` and the optional fifth argument of `stemFrame`. The player exposes live decisions at `mleko.snapshot().stems.conductor`.

[Edit rules](src/carbon-editor.mjs) changes only the affected source tokens. The editor works with drafts until Apply. [The live cards](src/carbon-conduct-ui.js) commit the selected section's role immediately. Bypassing Adaptive returns to the written scenes. Turning it back on restores the same authored rules.


## Carbon Counterpoint

[Counterpoint.mleko](Counterpoint.mleko) combines parts from two local recordings. A scene assigns a source to each of four roles. All offsets and fade lengths use the musical grid of the current lead deck. In the example, the first scene combines A's voice and bass with B's percussion and accompaniment. Four beats later, the drums overlap, the bass changes hands and the accompaniment fades out.

```mleko
counterpoint(enabled: true)
scene(0beat, fade: 0.5beat, vocals: dawn, drums: dusk, bass: dawn, harmony: dusk)
scene(4beat, fade: 1beat, vocals: dawn, drums: both, bass: dusk, harmony: rest)
```

### Source rules

Put these rules in a `carbon` block with a `lock` declaration and all eight `stem` declarations. A counterpoint score reserves `both` and `rest` as source choices. A deck's name selects its matching role. The `harmony` field selects the residual accompaniment. The separate `harmony(...)` rule continues to control pitch alignment.

| Field | Type and constraints |
| --- | --- |
| `counterpoint(enabled: …)` | One boolean declaration. A disabled arrangement retains and validates its scenes. Only one of Counterpoint and Handoff can be enabled at once. |
| First argument of `scene` | Offset in beats. Declare 1–16 scenes, starting at `0beat` and increasing strictly within the cycle. |
| `fade` | Incoming duration in beats, from zero through the distance to the next scene or loop boundary. |
| `vocals`, `drums`, `bass`, `harmony` | All required in this order. Each accepts either declared deck identifier, `both` or `rest`. |

The score and editor measure beats elapsed from zero. The live clock counts the first beat as 01. A source that starts before the first detected downbeat shows a pickup from the end of the preceding cycle. The active column describes the destination. During a fade, the strip meters and visual strands can show contributions from both scenes.

### Signal path

The [Blood evaluator](engine/carbon_counterpoint.blood) reduces the lead beat modulo the cycle and evaluates the active scene directly. Scene zero fades from the last scene. Seeking, swapping leaders, tempo drift and looping use the same function. A and B always refer to deck declaration order. A disabled or unreliable beat lock can leave recordings out of time even though the arrangement still follows the lead grid.

For each role, interpolate the pan angle from the preceding to the current source with cubic smoothstep. A lies at 0°, both at 45° and B at 90°. The two gains are the cosine and sine of the angle. Thus `both` gives each source about 0.7071, unchanged sources hold steady, and two sounding sources maintain unit sum of squared weights. A fade into or out of rest changes the radius with cosine or sine. Rest on both sides gives exact zero. Correlated material can still sound louder or quieter.

[Carbon](engine/carbon.blood) applies these weights alongside gain, mute and per-deck solo before freezing sidechain send levels. The scheduled gains drive the original and Timbre correction buses together. A rest silences the dry role. Recorded spill and previously triggered deck echoes can remain audible. Deck-wide analysis, section cues, ducking and sends still use the original track signals. The central [visual strands](src/carbon-art.mjs) use the corresponding strip lights and dry deck gains. A role set to `motion: none` or zero visual depth contributes no strand.

During Counterpoint, automatic balance passes both decks at their trims before deck effects. Moving the fader away from centre attenuates the opposite side. Bypassing Counterpoint restores the usual crossfade curve when automatic mix is on. Playing a single deck bypasses scene selection for auditioning while retaining its stem controls. The [transport](src/carbon-locked.mjs) samples automation at 100 Hz. A zero-length fade switches at the next sample of that automation grid, with interpolation between scheduled points. A live source edit ramps over 14 ms and rewrites future gain events on the existing audio queue.

### Native interface and editing

`mleko_carbon_compile` retains prior wire lengths for older scores. Counterpoint appends a presence tag, boolean and scene count at offsets 934–936 in the float64 record, followed by six numbers per scene. The role values 0, 1, 2 and 3 select A, B, both and rest. The largest record has 1,033 numbers.

`mleko_carbon_arrange` accepts the plan, eight part levels in deck order, the leader beat and a paired flag. It returns the eight gains and eight light levels. For an active pair, slots 16–19 give the current and previous indices, cycle beat and eased fade progress. Slots 20–27 hold the eight source weights. The previous `mleko_carbon_stem_frame` entry point remains available for unarranged playback. The [host adapter](src/carbon-core.mjs) exposes the scene through `stemFrame(levels, plan, beat, paired).scene`.

[Live cells](src/carbon-counterpoint.js) patch one source token and commit immediately. [The editor](src/carbon-editor.mjs) keeps a separate draft, preserves unrelated source and comments, and can insert a scene by splitting an interval where there is room. Delete preserves the first scene. Enabling Handoff bypasses Counterpoint in the draft and vice versa. Invalid drafts cannot be applied or exported. The saved file contains rules and deck names. Load the matching audio files separately.


## Carbon Stems

[Stems.mleko](Stems.mleko) gives both decks four independently playable and routable parts. Put `stem` and `sidechain` rules inside the same `carbon` block as a `lock` declaration. The lock may be disabled. Phrases, harmony, Timbre and transitions are optional.

```mleko
stem(dawn.vocals, gain: 1, motion: veil, depth: 0.85, mute: false, solo: false)
stem(dusk.harmony, gain: 1, motion: threads, depth: 0.7, mute: false, solo: false)
sidechain(dusk.harmony, by: dawn.vocals, depth: 0.35)
```

This lets vocals on deck A lower the harmonic accompaniment on B. The voice shapes a veil and the accompaniment controls the brightness and spread of threads. As the accompaniment gets quieter its threads fade. Swap the motion names to exchange the visual roles without touching the mix.

| Stem argument in source order | Type and meaning |
|---|---|
| First argument | A declared deck name followed by `.vocals`, `.drums`, `.bass` or `.harmony`. |
| `gain` | Linear level from 0 to 1. A gain of 1 preserves the isolated part's level. |
| `motion` | One of `veil`, `sparks`, `rings`, `threads` or `none`. Controls the additional visual layer. |
| `depth` | Visual amount from 0 to 1. Zero removes this layer while leaving audio alone. |
| `mute` | Boolean. Mute overrides solo. |
| `solo` | Boolean. If any part on a deck is soloed, only that deck's soloed parts pass. Multiple solos are allowed. |

All fields are required. Declare each part at most once. Missing parts pass at unity with no additional motion, subject to the same solo rule. Each target can have one sidechain, with a different declared part as sender on either deck. Both ends must be declared somewhere in the block. The sidechain's `depth` is a maximum reduction in linear gain from 0 to 1. It does not change the stem's separate visual depth.

### Routing and signal flow

The host measures stereo RMS in 480-sample intervals of each estimated source. It uses a compressed 0–1 level with fast attack and a faster release on drums than on the other parts. Lookup interpolates at each deck's current source time. Stopped sources contribute zero. The meter is a control signal, not a calibrated dB readout.

[Blood](engine/carbon.blood) first freezes each part's base gain after mute and solo. With input levels `L` and base gains `B`, a route from part `s` to part `t` gives `gain[t] = B[t] × (1 − depth × L[s] × B[s])`. Light strength is the target's level times its resulting gain times its visual depth. Motion `none` forces zero light. Reciprocal sidechains read the same frozen values, so evaluation order does not change the result. Levels are taken before the deck crossfader and Handoff gain. A running deck in a silent pre-roll can still control the other deck. Mute the sender to disconnect its influence.

The [transport](src/carbon-locked.mjs) schedules gains on the 100 Hz clock and interpolates in Web Audio. A strip change retargets the current gain over 14 ms, then updates future automation without changing the queue, position or pitch. [The visual renderer](src/carbon-art.mjs) uses the corresponding lights and source beats. Mute, zero depth and reduced motion suppress the individual layers. The underlying Carbon field still follows the two deck analyses.

### Separation and projection

[The splitter](engine/carbon_split.blood) analyses 48 kHz decoded audio locally on import. Its 4096-point stereo transform advances by 1024 frames with a Hann window. An 11-frame neighbourhood distinguishes sustained partials from short, spectrally broad onsets. A centre-weighted harmonic series search over roughly 82–422 Hz estimates one prominent voice. The remaining low band rolls off from about 117 to 199 Hz. Symmetric masks and overlap-add produce three stereo estimates. The harmonic part is the original recording minus those three, including any unclassified sound. This makes recombination accurate even when attribution is ambiguous.

[The host](src/carbon-split.mjs) yields during analysis. Wasm scratch stays bounded. The host retains decoded PCM and three source-length estimates. It computes residual harmony in bounded windows during metering and WAV export. Reading a full harmony channel through the compatibility getters caches that channel. Normal playback uses 92.16 MB per minute of stereo source and estimates at 48 kHz before temporary buffers, exports or browser overhead. File support depends on the browser decoder, duration and available memory. No media leaves the browser.

[The stretcher](src/carbon-stretch.mjs) chooses one stereo overlap location, resampling phase, bass correction and spectral gain curve on the full recording. [The projector](engine/carbon_project.blood) applies those decisions to the first three parts with independent overlap histories. Harmony takes the sample remainder of both the reference and correction. All four therefore stay aligned through fractional pitch changes and cuts. The playback queue uses a 110 ms launch margin for scores with stems. A deck's four buses meet before its bass exchange, crossfade, echo and output protection. The original 45 ms launch margin and single-mix renderer remain available on scores without stem rules.

The download beside a part writes the unprocessed source estimate in a stereo 48 kHz IEEE float WAV, including both channels for mono inputs. No gain, mute, sidechain, effects, time stretch or pitch correction is baked into the file. Align all four WAVs at the same sample to recover the decoded source.

### Editing and inspection

Use **Edit score → Stems** or select a role name on a deck. Pick a deck and role, adjust its controls and apply the checked score. Changes from the front mixer are immediate. Saved scores retain settings and routing, with recordings kept separate. Open an older locked score and add its first stem from the panel to start separation.

Inspect `mleko.plan.stems`, `mleko.snapshot().stems` or `mleko.frameAt(timeA,timeB).stems`. The arrays run in deck order A then B, each in the order vocals, drums, bass, harmony. `engine.splitDeck(index,buffer,progress)` returns a promise for the four stereo parts, level table and `at(seconds)` function. Returning false from the progress callback cancels the import. `engine.carbon.stemFrame(levels,plan)` evaluates audio gains and lights without playing sound.

The [compiler adapter](src/carbon-core.mjs) reads presence at slot 869 and eight rows of eight fields from 870 through 933. Each row holds presence, gain, motion, depth, mute, solo, sender index plus one (zero for off) and sidechain depth. Older records retain their exact lengths. Failed checks leave the current score intact.

## Carbon Timbre

[Timbre.mleko](Timbre.mleko) adds a shared sound policy for the two decks. Put one optional rule inside the `carbon` block of a score with `lock` and `harmony`. The rule may appear before those declarations. It works with or without phrase matching and Handoff.

```mleko
timbre(formants: 0.85, bass: 0.9, transients: 0.8, enabled: true)
```

| Field in source order | Type | Effect |
| --- | --- | --- |
| `formants` | Number from 0 through 1 | Blend in a correction for the displacement of broad resonances during transposition. Zero disables that correction. |
| `bass` | Number from 0 through 1 | Blend in independently aligned low frequencies during time stretching, including when the pitch is unchanged. |
| `transients` | Number from 0 through 1 | Reduce the formant correction during bursts of energy. Zero removes this extra protection. The independent isolated-attack guards remain active. |
| `enabled` | Optional Boolean, defaults to `true` | Turn both corrections on or off together without losing their settings. |

All three amounts are unitless and required. The player enables the rule when beat and key lock are both on. This `bass` is independent of `transition.bass`. The transition chooses which deck carries the low end of the mix. Timbre changes how that low end is rendered within each recording. The original score [Handoff.mleko](Handoff.mleko) exercises the uncorrected sound.

**Edit score → Timbre** edits the three strengths. The editor updates the matching source tokens and checks changes in Blood before applying them. The rule can be added from the panel on any eligible score. A failed check leaves the current performance intact. The stage switch and **T** change the active score immediately. Enable or disable this rule alone during playback to hear the same underlying render. Changing strengths and applying the score rebuilds the buses with an 8 ms fade, retaining the pending handoff when only Timbre has changed.

### How the audio path works

1. The clock plans the same source positions and pitch ratios as for Handoff. [Resampling](engine/carbon_tune.blood) and [waveform similarity overlap-add](engine/carbon_stretch.blood) select 40 ms stereo frames, 20 ms apart at 48 kHz. The matching reference always contains uncorrected samples.
2. [Bass alignment](engine/carbon_bass.blood) filters both directions with a sixth-order 150 Hz Butterworth low-pass. For mixed material with stable lows, a separate correlation search near the clock chooses one lag for both channels. A weak match, isolated attack or insufficient bass falls back to the original lag. The renderer blends only the low-frequency difference and releases the previous correction on return to steady playback.
3. [Formant correction](engine/carbon_colour.blood) packs left and right into a 4096-point complex FFT with the grain in the flat centre of a tapered window. Pairing opposite bins gives stereo power even for opposite polarity channels. Three moving averages bridge individual harmonics. If the pitch ratio is `p`, the envelope observed at `p × f` estimates the original envelope at `f`. The engine compares it with the shifted envelope at `f`, regularises weak bins, limits the gain to 0.25–4 and tapers the correction below 328 Hz and above 5.74 kHz. Silence, very sparse tones and isolated impulses skip this stage. The 128-sample burst detector scales the correction according to `transients`.
4. A symmetric real gain preserves relative phase across the stereo pair. The inverse transform produces the correction. It overlaps with the previous correction using the original grain weights. [The host](src/carbon-stretch.mjs) retains a separate short history per voice and reuses bounded Wasm scratch per deck. It clears histories on reset.
5. [The transport](src/carbon-locked.mjs) schedules a stereo reference and a time-aligned stereo difference per deck. The difference gain ramps over 18 ms for A/B switching. Both pass through the same bass exchange, mix, echo and output protection. While bypassed, the player still computes the correction for immediate comparison. Removing the rule avoids this extra work.

The renderer operates on a complete mix. It cannot recover harmonics absent from the source, separate a vocalist, or ensure identical vowel colour across large shifts. Test wider intervals on the actual material. If pitched percussion sounds too coloured, reduce `formants` or increase `transients`. If a changing bass line sounds unstable, lower `bass`.

### Compiler and verification

Inspect the immutable policy at `mleko.plan.timbre`. The [Blood parser](engine/carbon.blood) appends a presence flag and four values at offsets 864–868. The [host adapter](src/carbon-core.mjs) keeps the older record sizes when this extension is absent. All-zero and explicitly bypassed rules still round-trip. [Score](tests/timbre-score.test.mjs) and [editor](tests/timbre-editor.test.mjs) tests cover malformed rules, source preservation and old layouts. [Spectral tests](tests/timbre-colour.test.mjs) and [bass tests](tests/timbre-bass.test.mjs) exercise real Wasm audio. [The A/B null test](tests/timbre-switch.py) measures both Web Audio channels on either side of the two switch points and during each ramp.

## Carbon Stem Relay

[StemRelay.mleko](StemRelay.mleko) extends an ordinary [handoff](#carbon-handoff). The transition still chooses the overlap, tempo, key and final leader. The relay decides where and how each role passes between the two sources inside that overlap.

```mleko
relay(drums,   mode: auto,   at: 2beat,  window: 2beat, fade: 1beat)
relay(harmony, mode: blend,  at: 4beat,  window: 2beat, fade: 4beat)
relay(vocals,  mode: auto,   at: 9beat,  window: 2beat, fade: 2beat)
relay(bass,    mode: impact, at: 15beat, window: 2beat, fade: 1beat)
```

Write these four sibling declarations inside `carbon` alongside one `transition` and eight `stem` declarations. Their order is free. Each role occurs exactly once. A disabled transition can keep its rules while Counterpoint is active. Omitting all four preserves the ordinary whole-deck handoff.

| Field | Domain |
| --- | --- |
| Role | `vocals`, `drums`, `bass` or `harmony` |
| `mode` | `auto`, `space`, `impact`, `blend` or `fixed` |
| `at` | Nominal start in beats from the beginning of the overlap. The interval from `at` through `at + fade` must fit inside `duration`. |
| `window` | Search radius from 0 to 64 beats on either side of the start. The search is clipped to keep the entire fade inside the overlap. |
| `fade` | Duration from 0.125 through 64 beats. Fractional values are accepted for all three timing fields. |

### Decision and execution

1. The [handoff clock](src/carbon-handoff.mjs) waits for a reachable section pair. Both source positions come from the actual tempo maps, including the lock offset. For each eighth of a beat across the overlap it reads eight pre-routing envelopes. The host stores at most 513 such rows for the native call.
2. [Blood](engine/carbon_relay.blood) considers the nominal start, clipped window edges and interior eighth-beat positions. It compares outgoing release, incoming rise and sustained energy near the fade, with a small preference for the written start. Silence falls back to that start. A zero radius fixes timing while allowing Auto to choose the curve.
3. Auto gives competing vocals space, favours impact for attacks and can separate crowded bass. Otherwise it blends. Space fades to silence at the midpoint before opening the other part. Impact uses complementary smooth gains with the incoming source dominant by the midpoint. Blend uses an equal-power arc. Fixed uses the written start and a blend, ignoring the search radius.
4. The schedule stays fixed through tempo changes and pause or resume. The [transport](src/carbon-locked.mjs) schedules 100 Hz gain ramps from Blood. Solo, mute, trim, sidechains and visual intensity follow the individual parts. An active relay replaces the deck-wide bass shelf exchange and automatic crossfade. The centre of the balance control passes both deck buses at their written trims. Manual balance can attenuate either side. Deck-level reactions and duck or echo triggers respect the strongest participating lane on each deck. Echo tails can persist.
5. At the arrival all four weights belong to the incoming deck and it owns the clock. An unavailable or disabled handoff uses ordinary transport behaviour. During a search the outgoing deck remains in control. The handoff needs two reliable grids, loaded parts and enabled beat, phrase, harmony and handoff switches.

Editing only the relay parameters recalculates pending gain automation against the same pair while preserving scheduled PCM. Entering the editor and pasting large source changes temporarily target a 2.6-second reserve. Ordinary playback targets 1.4 seconds. A longer stall can still interrupt playback.

### Native and host interfaces

The compiler appends tag 1062 and four rows of mode, start, radius and length at 1063–1078, in vocals, drums, bass and harmony order. Earlier wire sizes remain valid. `mleko_carbon_relay_plan` returns four rows of start, fade, resolved curve and heuristic fit. Fit is a local comparison score. `mleko_carbon_relay_frame` returns eight gains, eight light intensities and eight weights in A then B order. The standard 19-slot deck frame remains available. Two additional gate values enable relay balance and reactions.

`mleko.plan.relay` holds the immutable written rules. `mleko.snapshot().handoff?.relay` exposes the scheduled transfers, beat and weights. `mleko.snapshot().stems` exposes the resulting gains and lights. For draft playback use `mleko.audition?.handoff?.relay`. The live chart samples the native curves and the Handoff editor shows the written windows.

## Carbon Handoff

[Handoff.mleko](Handoff.mleko) contains one predictive transition between the two local decks. Carbon analyses both recordings on import, compares their upcoming sections and schedules a joint tempo and pitch trajectory. The score is the source of truth for **Edit score → Handoff**.

```mleko
score "Handoff" {
  source dawn : Deck = local(ink: ice, trim: 0.92, tempo: auto, origin: auto)
  source dusk : Deck = local(ink: peach, trim: 0.92, tempo: auto, origin: auto)
  carbon(master: dawn, cycle: 16beat) {
    lock(dusk, to: dawn, pitch: preserve, offset: 0beat)
    harmony(mode: compatible, limit: 3st, confidence: 0.55, change: 4beat)
    phrase(length: 16beat, search: 32beat, confidence: 0.65)
    pair(drop, weight: 1)
    transition(dawn, to: dusk) {
      anticipate: 32beat
      duration: 16beat
      arrive: drop
      harmony: compatible
      tension: gradual
      bass: exchange
      resolve: native_key
    }
    on transition.tension { scatter: 0.85, pull: 0.92 }
    on transition.resolve { flash: 1, merge: 0.98 }
    at(0beat, mix: 0, pull: 0.35, scatter: 0.12)
  }
}
```

The compiler accepts one transition from the declared master to the other deck. Both names must match the lock. A transition requires a beat lock, phrase rule and harmony rule. The three locks must be enabled, both decks running and their grids reliable to start a transfer. Either visual cue may be omitted. Under each cue the two shown fields are required in order, with values from 0 to 1.

| Field in order | Type and meaning |
| --- | --- |
| `anticipate` | Whole beats from 1 to 256. Search this far ahead on the outgoing source. |
| `duration` | Whole beats from 1 to 64, at most the lookahead. The fade ends at the requested marker. |
| `arrive` | `drop`, `buildup` or `breakdown`. Both sources must have a matching marker. |
| `harmony` | `compatible` allows exact, relative and adjacent fifth relationships. `exact` requires the same tonic and mode where the evidence is strong. |
| `tension` | `gradual` eases the fader in and out. `linear` uses a straight fader sweep. Both use equal-power gain and a smooth tempo change. |
| `bass` | `exchange` hands the low end across the overlap. `blend` leaves the frequency balance unchanged. |
| `resolve` | `native_key` returns the new lead to original pitch. `matched_key` retains the selected shift. |
| `enabled` | Optional final Boolean, default `true`. Disabling Handoff restores ordinary Carbon routing. |

### Choosing a transition

[The host](src/carbon-handoff.mjs) projects source markers and key spans onto each recording's own beat grid. The phrase confidence, search distance, offset and enabled section types constrain the candidates. A weight of zero excludes a type. An explicit `cue` replaces that type's detections on its deck. Include multiple cues to compare several arrivals. The planner considers up to 32 eligible markers per deck. It only accepts a pair with room for the full overlap and valid stretch speeds from 0.5× to 2× at the sampled instants.

[Blood](engine/carbon_handoff.blood) evaluates each overlap at half-beat steps. It compares integer shifts within the harmony limit against both key timelines. The middle of the overlap carries the greatest weight. One interval is selected for the full transition. For a nonzero correction, reliable evidence must cover at least a quarter of the weighted overlap, and the interval must fit at least half of that evidence. A manual `none` protects the overlap from retuning. In exact mode, a strongly evidenced pair without sufficient exact-key support is excluded. When evidence is insufficient Carbon can crossfade with zero pitch correction. The ordinary harmony rule's change interval applies outside Handoff.

The ranking combines harmonic support (40%), section confidence (34%), tempo similarity (12%), cue proximity (7%) and time to arrival (7%), with a small penalty for larger transpositions. A score is a ranking, not a probability. With no eligible pair the outgoing deck stays in front. The search refreshes as new lead cues enter the horizon. The first chosen pair is held until completion or an explicit transport or score edit. This is a single transfer per run. The mix cycle never retriggers it.

### Clock, audio and visuals

The [100 Hz clock](src/carbon-clock.mjs) schedules each 10 ms row before playback. The incoming source can move silently into position before the fade. The two source grids share one interpolated BPM through the fade. Speed trim and score pace are evaluated against each deck's own beat. At the arrival the incoming recording takes ownership of the clock, including its own pace and trim. The original deck stays muted and can finish without stopping the new lead. Pause and resume preserve the chosen transition. Seeking, replacing a recording or applying a score replans from the new positions.

For normalized progress `p`, the smooth curve is `s = p²(3 − 2p)`. Given a selected interval `d` in semitones, native resolution shifts the outgoing deck by `−sd` and the incoming deck by `(1 − s)d`. Their offset stays constant. Matched resolution holds the outgoing at zero and the incoming at `d`. [Fractional pitch kernels](engine/carbon_tune.blood) feed the stereo stretcher in 20 ms hops. A rate of one on every Web Audio source preserves the scheduler's sample times. These are whole-mix pitch changes. Handoff on its own shifts the whole spectrum. Add [Timbre](#carbon-timbre) to compensate for some of the resonance movement.

[The transport](src/carbon-locked.mjs) schedules the output gain and two low shelves on the audio clock. Exchange moves an 18 dB cut at 135 Hz from incoming to outgoing between 34% and 66% of the fade. The inactive bass is attenuated and the leading bass returns to unity. Dragging the crossfader overrides only the gain curve. **Auto mix** returns it to the scored position. The timing, bass and pitch plans continue while the fader is manual.

Tension blends the score's scatter and pull targets into the deck fields. Resolution brings the two centres together and flashes at the arrival, easing back over two incoming beats. Reduced motion suppresses the animation. The actual leader controls the active clock readout and cyclic visual timeline. The declared master remains the starting direction of the saved score.

### Inspection and compatibility

`mleko.plan.transition` is immutable. `mleko.transport.preview()` inspects the next joint launch. During playback use `mleko.transport.rowAt().handoff` or `mleko.snapshot().handoff`. The phase progresses through `searching`, `waiting`, `mixing` and `landed` as applicable. Inspect `options`, `pair`, `progress`, `leader`, `tempo`, `mix`, `shiftA`, `shiftB`, `bassA`, `bassB`, `tension` and `resolve`. The pitch offsets are fractional semitones. The disc labels round to the nearest key. The transport's separate `shift` remains the difference in source beats.

The [Blood parser](engine/carbon.blood) appends slots 852–863 for lookahead, duration, section, harmony, tension, bass, resolution, enabled, scatter, pull, flash and merge. Absent visual cues use −1. Earlier records retain their lengths. The [adapter](src/carbon-core.mjs) installs the live leader for frame evaluation without changing the compiled score. [Clock tests](tests/handoff-clock.test.mjs) cover ranking, reversals, time boundaries and missing evidence. [Audio tests](tests/handoff-audio.py) measure the rendered channels.

## Carbon harmonic matching

[Harmony.mleko](Harmony.mleko) uses local recordings. This minimal example leaves the first deck at its original pitch, detects both keys, overrides the second deck for eight source beats, then resumes detection.

```mleko
score "Harmonic pair" {
  source dawn : Deck = local(ink: ice, trim: 0.92, tempo: auto, origin: auto)
  source dusk : Deck = local(ink: peach, trim: 0.92, tempo: auto, origin: auto)
  carbon(master: dawn, cycle: 16beat) {
    lock(dusk, to: dawn, pitch: preserve, offset: 0beat)
    harmony(mode: compatible, limit: 3st, confidence: 0.55, change: 4beat)
    key(dusk, at: 16beat, value: Bb_minor)
    key(dusk, at: 24beat, value: auto)
    at(0beat, mix: 0.5, pull: 0.5, scatter: 0.1)
  }
}
```

### Types and score rules

One optional `harmony` statement requires a `lock`. A phrase rule is independent. A tempo adjustment preserves pitch on each deck. Harmonic correction adds a separate, intentional transposition on the follower. The exact argument order is shown below.

| Argument | Type | Effect |
| --- | --- | --- |
| `mode` | `compatible` or `exact` | Select the allowed key relationships. |
| `limit` | Whole semitones from `0st` through `6st` | Bound movement in either direction. Zero allows classification without transposition. |
| `confidence` | Number from 0 through 1 | Both source estimates must reach this threshold. A manual key has confidence 1. |
| `change` | Whole beats from `1beat` through `64beat` | Spacing of automatic decisions on the leader grid. |
| `enabled` | Optional Boolean, default `true` | Suspend or resume matching while retaining the policy and overrides. |

Each `key(deck, at: position, value: key)` needs a declared deck and a harmony rule. The compiler accepts up to 64 distinct deck and beat pairs in any order. Positions are integers from `0beat` through `1000000beat`. Beat zero includes any lead-in. Later positions use the source grid with tempo changes. Out-of-range markers remain in the score and have no effect on this recording.

Use a root from `C Db D Eb E F Gb G Ab A Bb B`, followed by `_major` or `_minor`. Use flats for accidentals because `#` begins a comment. A key describes the source. It remains active until the next marker on that deck. Use `none` to suppress correction through a passage, or `auto` to return to local detection. These markers are absolute and follow the source through loops, skipped passages and repeats. The mix automation cycle does not repeat them.

### From audio to a decision

1. [The scanner](src/engine.mjs) reuses the stereo 20 Hz chromagram. It yields between blocks while another deck plays. [Blood](engine/carbon_tonal.blood) compares all 24 major and minor profiles over three and eight seconds of context. A smoothed path includes an explicit unknown state and refines change times against nearby chroma edges. Observations are a quarter second apart. [The adapter](src/carbon-tonal.mjs) processes overlapping 64-second blocks, then merges contiguous estimates with their mean confidence. Confidence is a heuristic score.
2. [The deck grid](src/carbon-deck.mjs) checks an independent sharp-attack sequence when sustained tones interfere with the primary pulse. This fallback needs a higher confidence of at least 0.74 and attacks across more than 70% of the file. A pinned tempo still takes precedence.
3. [The clock](src/carbon-clock.mjs) resolves both source positions after beat and phrase matching. During lock, [Blood](engine/carbon_harmonic.blood) samples the centre of the current leader interval. For a continuous reliable run this puts a detected change on its nearest interval boundary. A short modulation between centres can be skipped. The probe never crosses a manual key, unpitched passage or weak estimate. These take effect on the source timeline. With both decks playing and lock enabled but no usable beat match, harmony uses unquantized source time. A single deck or disabled lock always plays without harmonic correction.
4. In `exact` mode, the target must share the tonic and mode. A major/minor conflict leaves pitch unchanged. In `compatible` mode, two keys in the same mode can also be a fourth or fifth apart. Opposite modes must be relative major and minor. For example, C major and A minor require zero movement. Choose the smallest permitted absolute shift, preferring the same key and then downward motion for ties. An unknown key, weak evidence or an unreachable target returns zero shift and a reason.
5. For nonzero shifts, [the Blood resampler](engine/carbon_tune.blood) applies a 32-tap, 512-phase windowed sinc bank at a ratio of 2 raised to the semitone shift divided by 12. [Stereo overlap-add](engine/carbon_stretch.blood) compensates for the ratio on the original beat timeline. The 100 Hz planner passes a shift to each 20 ms audio hop. The overlap blends consecutive grains. Zero-shift passages use the existing stretch path. No playback-rate or detune automation is required on Web Audio nodes.

### Inspection and binary layout

`mleko.deck(i).keys` exposes detected spans. `mleko.deck(i).grid.keys` includes score cues. `mleko.snapshot().harmony` gives the preview while stopped and the current decision during playback. Inspect `a`, `b`, `leader`, `status`, `shiftA`, `shiftB`, `outputA`, `outputB` and `quantized`. Shifts are semitones. The existing transport field `row.shift` remains a beat offset.

The checked record reserves slots 654–659 for mode, limit, threshold, beat interval, enable flag and key count. Mode codes are 1 for compatible and 2 for exact. Triples from 660 hold deck, beat and source key, up to 852 doubles in total. Keys 0–11 encode C through B major, 12–23 encode minor, −1 means none and −2 means auto. A score without harmony keeps the older record length. See [the parser](engine/carbon.blood), [immutable plan](src/carbon-core.mjs) and [policy tests](tests/harmony-clock.test.mjs).

## Carbon phrase lock

[Phrase.mleko](Phrase.mleko) adds structural matching to the [beat clock](#carbon-beat-lock). The two clocks first agree on beat phase. The planner then aligns like sections, with whole-beat edits on the follower where necessary. This is a separate feature from Refrain’s recurring musical pattern detector.

```mleko
score "Crossing" {
  source dawn : Deck = local(ink: ice, trim: 0.92, tempo: auto, origin: auto)
  source dusk : Deck = local(ink: peach, trim: 0.92, tempo: auto, origin: auto)

  carbon(master: dawn, cycle: 16beat) {
    lock(dusk, to: dawn, pitch: preserve, offset: 0beat)
    phrase(length: 16beat, search: 32beat, confidence: 0.65, enabled: true)
    pair(buildup, weight: 0.8)
    pair(drop, weight: 1)
    pair(breakdown, weight: 0.75)
    at(0beat, mix: 0.5, pull: 0.54, scatter: 0.12)
  }
}
```

### Types and defaults

| Field | Type and meaning |
| --- | --- |
| `phrase` | One optional rule. Requires a declared pitch-preserving lock. |
| `length` | 1–128 whole beats. Preferred uninterrupted span before a matched cue. The scheduler halves it until it fits. Also favours jumps by entire phrases. Independent of the automation cycle. |
| `search` | 1–128 whole beats. Maximum displacement from the initial beat alignment and maximum correction between successive pairs. This limits how much music can be skipped or repeated. |
| `confidence` | 0.6–1. Both detected sections must meet this minimum. |
| `enabled` | Optional boolean, true by default. Disabling phrase matching keeps beat lock. Disabling beat lock suspends both. |
| `pair` | One optional rule per distinct section kind. `buildup`, `drop` and `breakdown` are valid. `weight` ranges from zero to one. Omitted weights default to one. Zero excludes that kind from matching. |
| `cue` | Up to 64 score markers total, each at a whole source beat from 0 to 1,000,000. Beat zero is the origin of that deck. One cue per deck and beat. |

Use `cue(dusk.drop, at: 44beat)` inside `carbon` to supply a known location. A cue replaces the detected list for that deck and section kind. Add another cue of the same kind to include another occurrence. Other kinds retain their detections. Remove the last override to restore automatic analysis. Out-of-recording cues are ignored. A manual cue wins when several labels coincide at one beat. Both `pair` and `cue` require a phrase rule. Source positions follow individual tempo maps, even when the leader changes.

### From markers to audio

1. The shared listener measures each recording. The existing [section detector](src/choreography/structure.mjs) estimates changes in its energy and frequency bands. The [deck adapter](src/carbon-deck.mjs) retains detections with confidence of at least 0.6. The [arrangement adapter](src/carbon-arrangement.mjs) snaps each to the nearest local beat, preserving the original estimate in `detectedTime`. The grid’s performance events drive the mixer and visuals.
2. The [Blood matcher](engine/carbon_phrase.blood) finds a high-scoring chronological chain without crossed or reused markers. Each reward uses the pair weight times the square of the lower confidence. Corrections incur a cost, including a penalty for splitting the requested phrase length. The matcher skips infeasible repeats. One planning pass considers up to 512 eligible future markers per side and 2,048 candidate pairs. A new pass follows the last pair or a clock restart.
3. The [native splice planner](engine/carbon_splice.blood) converts the chain into follower displacements. A later follower section needs a skip. An earlier one needs a repeat while there is still material before its cue. Up to 16 passes are allowed per pair. When there is room, the edit occurs half a beat away from the accent and leaves a phrase of uninterrupted material before it. The lead deck keeps its position. The lock’s fractional offset remains in force.
4. The [clock](src/carbon-clock.mjs) applies these displacements on its 10 ms schedule, continuously projecting both clocks through their tempo maps. The [stretcher](engine/carbon_stretch.blood) uses its standard 20 ms output hops and adds a 12 ms crossfade on phrase-mode discontinuities. A cut or repeat changes the order of source samples. Dense material or lyrics can make that edit audible. An unavailable pair falls back to beat-only playback. Unsupported rate or missing beat evidence can release beat lock as described below.

### Host interface

Use `scan.gridFor(plan.decks[i], plan)` for each deck. The extra plan argument includes the marker overrides. `engine.carbon.arrangement.match(plan, leaderMarkers, followerMarkers, leaderBeat, followerBeat)` returns matched pairs. The native entry points are `mleko_carbon_phrase` and `mleko_carbon_splice`. In the standalone player, `mleko.transport.forecast()` previews from current positions. While playing, read `mleko.transport.rowAt().phrase` to inspect the scheduled route, next pair, pending edit and beats remaining. The first beat of a cue is zero-based on its own recording. The upper-right performance cycle uses one-based labels.

New compiled scores use slots 62 and 63 for preferred length and cue count. Starting at 456, the record adds search, confidence, enabled and three weights in buildup, breakdown, drop order. Starting at 462, each cue occupies three doubles for deck, kind and beat. The maximum size with phrases alone is 654 doubles. Harmony can extend that record. A score without either rule retains its original record size.

## Carbon beat lock

[Lock.mleko](Lock.mleko) extends the two-deck Carbon score. A minimal standalone version follows.

```mleko
score "Carbon" {
  source dawn : Deck = local(ink: ice, trim: 0.92, tempo: auto, origin: auto)
  source dusk : Deck = local(ink: peach, trim: 0.92, tempo: auto, origin: auto)

  carbon(master: dawn, cycle: 16beat) {
    lock(dusk, to: dawn, pitch: preserve, offset: 0beat, enabled: true)
    pace(0beat, speed: 1)
    pace(6beat, speed: 1.04)
    pace(12beat, speed: 0.98)
    at(0beat, mix: 0.5, pull: 0.54, scatter: 0.12)
  }
}
```

### Lock and pace

| Expression | Meaning |
| --- | --- |
| `lock(dusk, to: dawn, …)` | One optional lock. The target must be the clock deck. The follower must be the other declared Deck. |
| `pitch: preserve` | Required policy. Both sources use pitch-preserving playback, including while unlocked in the new player. |
| `offset: 0.25beat` | Place the follower a quarter beat ahead of the leader on the grid. The range is 0beat–1beat. One beat has the same phase as zero. |
| `enabled: true` | Optional, defaults to true. False releases both clocks and bypasses the pace curve while retaining its values. |
| `pace(6beat, speed: 1.04)` | At beat six, the leader reads 1.04 seconds of its source per output second, before manual trim. This is a ratio, independent of the local source tempo. |

With lock declared, supply zero to 64 pace keys. The first must be at 0beat. Keys increase strictly inside the cycle. Each speed is between 0.75 and 1.25. With no keys, the leader follows its recording at its original rate before manual trim. The curve uses cubic smoothstep through the seam. The `at` keys still define the separate mix and image curves. A valid score needs at least one `at` key.

### Audio clock

For each output step the host asks the Blood grid for the leader's beat at its source position. On acquisition, `mleko_carbon_align` finds the nearest follower beat with the requested fractional offset. A neighbouring integer is tried if the nearest beat falls outside the recording. The host retains that displacement and inverts the follower's tempo map at every step. Rounding displayed BPM never enters the calculation. A seek, loop wrap, applicable control change or new score allows the clocks to reacquire. The lock aligns beat phase. Musical bar numbers and song sections stay independent.

The native [drift detector](engine/carbon_drift.blood) refines attacks within 10 ms listener frames. A weighted path tracks local tempo across missing onsets. Stable grids with convincing subdivisions keep their prior timing. The analyser declines to infer a beat from too little evidence. A manual tempo pin bypasses the inferred tempo changes. The [planner](src/carbon-clock.mjs) reports `armed` while waiting for both decks, `locked` in phase and `free` when bypassed. It reports `pulse` for untrusted grids, `range` for unsupported rates or `short` when the clip contains no matching beat.

The [stereo time stretcher](engine/carbon_stretch.blood) uses waveform similarity overlap-add with 40 ms grains and a 20 ms hop at 48 kHz. Both channels share the selected lag. High-contrast attacks constrain the grain search. A wider search is available for smooth sub-bass. [Web Audio scheduling](src/carbon-locked.mjs) queues fixed-rate buffers at 160 ms intervals, about 1.4 seconds ahead. Its gain envelopes and playheads use the same 100 Hz schedule. Two echo taps crossfade while the silent tap retimes. Transport restarts budget 45 ms without stems or 110 ms with stems and use an 8 ms fade. The scheduler immediately targets 480 ms of reserve, then checks every 35 ms and renders up to four blocks per callback. Draft monitoring targets 2.6 seconds of reserve. If fewer than 12 ms remain at refill, the scheduler discards the expired work and recovers both decks from their shared clock. Excessive stalls can cause a gap. The player reuses at most 32 spare stereo buffers after their sources have ended.

### Native interface

`mleko_carbon_compile` still accepts the 328-double base buffer for a score without pace keys. Fields 58–61 hold follower index plus one (zero means absent), phase offset, pace count and enabled flag. Pace entries append pairs of beat and speed from slot 328. Allocate 456 doubles for the largest record. `mleko_carbon_pace` evaluates the speed at any signed beat. The remaining audio entry points are `mleko_carbon_attack`, `mleko_carbon_drift` and `mleko_carbon_stretch`. All of these share the same binary with the original Carbon implementation below.

## Carbon

[Carbon.mleko](Carbon.mleko) binds two independent recordings to a single performance. The first declared Deck is A and the second is B. Either can drive the repeating automation. The standalone player uses the same compiled WASM module as the other instruments. The dedicated Carbon grammar shares the lexer and names with the existing type system.

```mleko
score "Carbon" {
  source dawn : Deck = local(ink: ice, trim: 0.92, tempo: auto, origin: auto)
  source dusk : Deck = local(ink: peach, trim: 0.92, tempo: auto, origin: auto)

  carbon(master: dawn, cycle: 16beat) {
    # The last key flows back to the first.
    at(0beat, mix: 0.5, pull: 0.54, scatter: 0.12)
    at(4beat, mix: 0.2, pull: 0.24, scatter: 0.34)
    at(8beat, mix: 0.5, pull: 0.96, scatter: 0.08)
    at(12beat, mix: 0.8, pull: 0.38, scatter: 0.57)

    # The other deck opens an echo or makes room in the mix.
    duck(dusk, by: dawn.bass, depth: 0.42)
    duck(dawn, by: dusk.bass, depth: 0.28)
    echo(dawn, by: dusk.hit, delay: 0.75beat, send: 0.4)
    echo(dusk, by: dawn.air, delay: 0.5beat, send: 0.32)

    on dawn.drop { pull: 0.92, scatter: 0.76, flash: 0.94 }
    on dawn.buildup { pull: 0.83, scatter: 0.41, flash: 0.5 }
    # Bring A forward while B breaks down.
    on dusk.breakdown { pull: 0.28, scatter: 0.8, flash: 0.12, mix: 0.15 }
  }
}
```

### Decks and automation

- Declare exactly two different Deck names before the carbon block. The identifiers carry through the score. `local` binds a slot to a decoded recording. It takes ink and trim, followed optionally by tempo and origin together. The inks are ice, peach, rose, gold, orange, lime and cream. Trim is a linear gain from 0 to 1.
- Use `auto` or a tempo from 40bpm to 240bpm. Origin is `auto` or the position of the first beat from 0s to 120s, specified in seconds or milliseconds. For instance, `tempo: 126bpm, origin: 45ms` gives a fixed clock with its first beat 45 ms into the file.
- Master refers to a declared Deck. Cycle is a whole number of beats from 1 to 256. Provide 1–64 strictly increasing keys beginning at 0beat, ending before the cycle length. Fractional positions such as 3.5beat are allowed. Blood uses cubic smoothstep between neighbouring keys, including the wrap back to zero.
- Every key has mix, pull and scatter in that order. These are unitless values from 0 to 1. A mix of 0 isolates A, 1 isolates B and 0.5 puts both at equal power before trim and ducking. Pull brings the two fields together. Scatter disperses the particles and changes their contours.

### Musical interaction

A route targets one Deck and reads a signal from the other. A Deck can receive one duck and one echo. Repeated effects or self-routes are compile errors. Both routes use the measured input before mixing, so reciprocal routes do not create a feedback loop.

| Signal | Measurement |
| --- | --- |
| energy | Full-band level |
| bass | Low-frequency level |
| air | High-frequency change |
| hit | Fast transient envelope |

`duck(dusk, by: dawn.bass, depth: 0.42)` lowers dusk by up to 42% of its linear gain. `echo(dawn, by: dusk.hit, delay: 0.75beat, send: 0.4)` lets a hit on dusk open a single delayed copy of dawn. Delay is measured on the receiving deck’s current speed-adjusted clock, from 0.125beat to 2beat. Depth and send range from 0 to 1. The controlling deck’s pre-effect gain scales the route. Both effects fade out when their controlling deck leaves the mix.

`on` accepts flow, buildup, drop and breakdown, once per section per deck. Pull, scatter and flash are normalized targets. The optional final mix field sets a fader target, weighted by the cue's section envelope and deck trim while both decks run. A second cue blends with the first in proportion to its weight. Manual crossfading overrides these targets. Visual section weights depend on the resulting deck levels. Flow covers passages outside detected events. Section edges ease over a quarter beat.

### Runtime

Use `engine.check(text)` for a preview and `engine.compile(text)` to commit a valid score. Both paths return an immutable Carbon plan or a diagnostic. The standalone Carbon source editor accepts up to 64 MiB of UTF-8. `engine.scanDeck(index, buffer)` keeps one listener per deck and returns grid construction and deterministic signal lookup. Use `scan.gridFor(plan.decks[index])` and `scan.signals(grid, seconds, playing, rate)` to supply a frame to `engine.carbon.frame({a, b, mix}, plan)`. The manual fader sentinel is −1. The packed instrument also exposes `mleko.frameAt(secondsA, secondsB)` for a silent view at original speed.

Blood implements the [typed grammar and two-clock evaluator](engine/carbon.blood), [performance envelopes](engine/carbon_lanes.blood) and existing [beat grid](engine/grid.blood). The shared host builds the section map and coordinates decoding, Web Audio scheduling, Canvas 2D drawing and source editing. The WASM entry points are `mleko_carbon_compile`, `mleko_carbon_frame` and `mleko_carbon_lanes`. The 328-double base record holds a header, two deck declarations, four possible routes, eight visual section rules, up to 64 keys starting at offset 64, and eight optional section mix targets at 320–327. The [adapter](src/carbon-core.mjs) handles storage and preview isolation.

The following chapters describe the earlier instruments in this shared engine. Each has its own performance surface.


## Rest

[Rest.mleko](Rest.mleko) is a playable score with one Track. Use [the offline player](dist/Rest.html) to perform or edit it. Controls write individual value tokens, retaining the surrounding source and comments. The editor accepts a self-contained score of at most 16 KiB.

```mleko
# A missing hit stays silent until you choose to answer it.
score "Rest" {
  source song : Track = local("Night Current")
  styles {
    grid(beats: 4, bars: 4, origin: auto)
  }

  rest(song, cycle: 4beat, step: 0.5beat,
       history: 3, threshold: 0.72) {
    listen(band: all)
    anticipate(over: 1beat, tension: 0.8)
    gap(hold: 0.75beat, depth: 0.9)
    answer(length: 0.5beat, gain: 0.7, release: 1beat)
  }
}
```

| Field | Accepted values | Effect |
| --- | --- | --- |
| cycle | 1–16 whole beats | Distance between repetitions |
| step | 0.25beat, 0.5beat, 1beat | Separation between candidate slots |
| history | 2–8 whole cycles | Number of earlier cycles checked |
| threshold | 0.5–1 | Minimum pattern confidence |
| band | all, kick, snare, accent | Search all three attack bands or one |
| over, tension | 0.125–8 beats, 0–1 | Lead time and strength of the approach |
| hold, depth | 0.125–8 beats, 0–1 | Duration and size of the opening |
| length, gain | 0.125–2 beats, 0–1 | Sample length at the earlier tempo and linear playback gain |
| release | 0.125–8 beats | Length of the answering ripple |

All parameters in the rest block are required, in the order shown. Use the literal suffix `beat` for durations. The grid is optional. It can use the measured origin and tempo or specify both. In the shared compiler a completed stage can also declare one Rest block. A stage import carries the Rest block and inherits its grid-only styles declaration if the importing score supplies no styles block. The dedicated editor runs a single local Rest score.

### Interpreting the result

The host decodes the recording to 48 kHz PCM. The shared scan measures 10 ms windows and builds a musical timeline. [Blood](engine/absence.blood) compares peaks in bass, residual body and high-frequency change. A candidate needs support in at least three quarters of recent cycles, including the latest one, with two supporting attacks at minimum. An inconsistent onset phase or an attack at least 42% as strong as expected rules out the slot. A look ahead rejects many quiet endings. The strongest qualifying band wins and an earlier attack supplies the default sample. The analysis uses the recording, including neighbouring material, so it is intended for loaded files.

`engine.rests()` returns a frozen list ordered by time. Each item exposes the predicted time in seconds, the measured beat and grid beat, band, confidence, expected and observed strengths, the selected source position and the per-cycle strengths and times. Only earlier hits above the support floor can be selected. The player schedules armed responses against the Web Audio clock. Visual frame timing does not determine audio onset.

`engine.restPose(delta, answerAge)` accepts signed beats from the expected hit and beats since an answer, with −1 for no answer. [Blood](engine/rest.blood) returns anticipation, gap and ripple. The renderer draws the filaments in Canvas 2D. The browser handles file input, Web Audio, the interface and scheduling.

### Native layout

For Rest scores the compiler needs 2,050 f64 slots. Slot 2037 marks presence. Slots 2038–2049 contain cycle, step, history, threshold, band index, over, tension, hold, depth, length, gain and release in order. Earlier layouts remain usable. Clear a shared scratch record when switching to shorter plans.

`mleko_absence` takes three contiguous f32 envelope arrays, an f64 grid with a final boundary and the detector settings. A failure returns zero. A successful call returns one plus the result count. Each row holds slot, seconds, band index, confidence, source slot, source seconds, expected and observed strength, followed by history strengths then history seconds. The [adapter](src/absence.mjs) handles allocation and beat conversion. `mleko_rest_pose` writes three f64 values.

The following chapters document other parts of the shared engine. Their existing examples use their respective players.


## Follow

In [Echo](Echo.mleko), the optional `follow` declaration comes after `gestures` and before the optional `evolve` block. Omitting it retains the previous Refrain detector and five-input evolution rules. Using it alone retimes recall without changing the pad numbers or adding a visual transform.

```mleko
refrain(song, span: 6beat, step: 4beat, threshold: 0.65) {
  visuals(mix: 1, fade: 1beat)
  gestures(mode: recorded, gain: 0.8)
  follow(tempo: 0.3, key: 6st, arrangement: 0.65)
  evolve {
    turn <- tempo * 0.7turn
    hue <- transpose * 0.5turn
    abstract <- arrangement * 0.72
    shift <- transpose * 6pad
    swing <- tempo * 0.18beat
    pressure <- energy * 0.75 - arrangement * 0.45
  }
}
```

| Argument | Meaning |
| --- | --- |
| tempo | Allowed fractional speed change, 0–0.5. 0.3 allows 70–130% speed. Zero uses the original duration. |
| key | Maximum distance around the pitch-class circle, 0st–6st in whole semitones. Applies when a single shift is supported by the audio. |
| arrangement | 0–1 weighting. Increasing this gives the stronger of the rhythmic and harmonic contours more influence and discounts the weakest spectral band. It is not a cutoff on the displayed difference. |

Follow enables three more inputs per rule. Use each at most once, with the target units listed under Variations.

* `tempo` is source duration divided by return duration, minus one.
* `transpose` is signed pitch-class displacement divided by six. The tritone is +6st. Weak or ambiguous pitch evidence yields zero and a false tonal flag. This cannot distinguish equivalent octaves or identify a change of mode.
* `arrangement` is a 0–1 estimate of residual change after matching. It combines band contour mismatch (55%), disagreement between the strongest and weakest bands (25%) and pitch sequence mismatch (20%). A change of timbre or an imperfect alignment can also affect it.

The score can map a key change to a colour or pad shift. Pads are samples in the active bank. Moving a gesture to another pad does not pitch-shift its audio.

### Search and alignment

[Blood pitch analysis](engine/chroma.blood) uses the Milk FFT to extract pitch-class peaks at 20 Hz. [The matcher](engine/echo.blood) samples source windows every step beats and searches later elapsed time independently of the target grid. It shortlists duration and start hypotheses with contour correlations and pitch votes, then compares all 12 rotations against the temporal pitch sequence. It suppresses overlapping returns and prevents references to previous returns. The threshold applies to similarity, not a calibrated probability.

A second pass uses 10 ms amplitude envelopes to refine the endpoints. Dynamic programming chooses ordered beat times, with penalties for displacing and stretching beats. Local corrections are limited to ±100 ms. Both directions use the same piecewise linear map. The renderer looks up a source beat at the current time. The sampler applies swing in source beats before mapping the tap into destination seconds. This works equally on seeks and repeated playback.

The search can miss changed instrumentation, heavily rearranged sections and abrupt tempo changes. Similar rhythms can still give false matches. It assumes an ordered phrase with a single pitch shift and enough material in common. It uses at most 65,536 source beats, 1,024 matches and source windows of at least 0.8 s. Beyond 450 seconds of separation, only source starts divisible by 32 beats search the full remaining recording.

### ABI

Allocate 2,037 f64 slots for new scores. Follow sets flag 2033 and stores tempo, key and arrangement in 2034–2036. With evolution, slots 1977–2032 hold seven rows of eight coefficients in legacy order followed by tempo, transpose and arrangement. The shorter legacy layouts still work. `mleko_echo_find` returns one plus the result count or zero on invalid input. Each row stores 13 measurements and span + 1 timestamps. `mleko_echo_map` converts source beat offsets to absolute seconds or inverts the same map. See [the host adapter](src/echo.mjs).

## Variations

[Variations.mleko](Variations.mleko) uses the optional `evolve` block inside a [Refrain](COMPILER.md#refrain) policy. Place it after `gestures`. Omitting the block preserves exact recall. No recording, video frames or gesture events are stored in the score.

```mleko
refrain(song, span: 6beat, step: 4beat, threshold: 0.75) {
  visuals(mix: 1, fade: 1beat)
  gestures(mode: recorded, gain: 0.8)
  evolve {
    turn <- visits * 0.095turn + bass * 0.18turn
    hue <- visits * 0.21turn + brightness * 0.4turn
    spread <- energy * 0.7 - visits * 0.06
    abstract <- visits * 0.13 + contrast * 0.55
    shift <- visits * 1pad + bass * 2pad
    swing <- visits * 0.04beat + brightness * 0.1beat
    pressure <- energy * 0.75 - visits * 0.08
  }
}
```

### Measurement and timing

Each source interval has its own return count. Measurements and visit numbers come from the complete recording, in chronological order. Playback loops and seeks never add a visit. Editing the detection settings or grid can change which phrases match and how they are numbered. Every return starts from the original pose and take, avoiding accumulation of changes across visits.

The five inputs are constant over a single return. The underlying scene still moves with the original phrase and the Stage responds to live inputs. The visual envelope fades the evolved image in and out. Gestures have their own enable and gain settings independent of the visual fade.

| Input | Meaning |
| --- | --- |
| `visits` | 1 on this original's first return, then 2, 3 and so on |
| `energy` | Signed change in full-band energy |
| `bass` | Signed change in the low-band share of that energy |
| `brightness` | Signed change in the high-band share |
| `contrast` | 1 minus the detector's similarity score |

For each band, [Blood](engine/changes.blood) sums the squared quarter-beat RMS measurements over the matched window. For energy or band share, the signed change is `(return − original) / (return + original)` with a zero guard. It ranges from −1 to +1. The displayed percentages are normalized changes. Halving amplitude alone gives an energy reading near −60% while the spectral shares remain stable. These measures are relative to the source recording and have no genre dependency.

### Rules and units

Use one to seven distinct target assignments in any order. Each assignment is a signed sum of one to five terms. Write each term as an input times a nonnegative decimal coefficient. A negative first term starts with a minus before its input. Later terms use plus or minus. Each input can appear once per target. Missing targets leave the corresponding controls unchanged. Coefficient units are required where shown. Unknown names, duplicate terms, wrong units and out-of-range coefficients fail compilation before the running score changes.

| Target | Maximum magnitude per term | Result on the recalled material |
| --- | --- | --- |
| `turn` | `1turn` | Rotate each 3D form around an oblique axis. One turn is 360 degrees |
| `hue` | `1turn` | Rotate colour around the neutral RGB axis |
| `spread` | 2 | Change voice spacing, swarm radius and form size. Clamp the control to ±0.65 |
| `abstract` | 2 | Add to the authored abstraction, then clamp the result to 0–1 |
| `shift` | `8pad` | Round the sum to the nearest pad, half away from zero. Wrap through pads 1–9 |
| `swing` | `0.5beat` | Move offbeats by up to ±0.24 beat, leaving every whole beat fixed |
| `pressure` | 2 | Clamp to ±1, then multiply recorded pressure by score gain and by 1 plus this value. Clamp the final result to 0–1 |

For a tap with fractional beat position `f`, the beat displacement is `16 × swing × f² × (1 − f)²`. It reaches the full swing value at half a beat. The bound preserves event ordering and keeps every tap inside its beat. The new beat resolves through the tempo grid at the return. A fully muted return schedules no taps. Manual replay and export use the original events. With a changing live bank a pad number may select a different cut.

### Runtime and verification

[The native compiler](engine/evolve.blood) sets slot 1976 to 1 and stores 35 signed doubles in slots 1977–2011. Rows follow target order above and columns follow input order. Allocate 2012 f64 slots, cleared before compilation, to support all score formats. Earlier scores retain their shorter layouts.

* `mleko_return_changes` converts detector bins and sorted pairs into five measurements per return.
* `mleko_evolve` applies the matrix, including target bounds and pad rounding. `mleko_variation_matrices` supplies column-major 3D and colour matrices for the renderer.
* `mleko_vary_tap` takes the beat offset, key, gain-adjusted pressure and the three gesture controls. It writes the transformed offset, key and pressure.
* [The browser adapter](src/variations.mjs) caches measurements by recording, grid and detector settings, evaluates score edits and passes poses to WebGL 2. `engine.refrains()` exposes immutable `evolution.inputs` and `evolution.outputs` per return. [Takes](src/takes.mjs) schedules the altered samples on the Web Audio clock.

[Native numerical checks](evidence/evolve.json) · [Real recording and gain controls](evidence/variation-audio.json) · [Gesture measurements](evidence/variation-gestures.json) · [Preview comparisons](evidence/variations.json)

## Refrain

The [Refrain score](Refrain.mleko) defines one policy at score scope. A linked entry can use the Track imported from its stage. Declare the block in the entry alongside `motion`, outside the individual voices. The argument order is fixed.

```mleko
refrain(song, span: 8beat, step: 4beat, threshold: 0.70) {
  visuals(mix: 1, fade: 1beat)
  gestures(mode: recorded, gain: 0.8)
}
```

| Argument | Type and range | Effect |
| --- | --- | --- |
| `song` | Bound `Track` | Use the active local recording and its musical grid |
| `span` | 4–64 whole beats | Length of the source and each return |
| `step` | 1–16 whole beats, at most span | Distance between candidate starts, beginning at beat zero |
| `threshold` | 0.5–1 | Minimum similarity, inclusive |
| `mix` | 0–1 | Maximum contribution of the remembered pose and style. Zero allows gestures alone |
| `fade` | 0 to half the span, in beats | Duration of each edge of the visual dissolve. Zero cuts immediately |
| `mode` | `recorded` or `off` | Allow or suppress the performer's recorded taps on returns |
| `gain` | 0–1 | Multiplier on the pressure of recalled taps. Zero silences them |

### How phrases are chosen

The host decodes audio locally at 48 kHz, downmixing multichannel input for analysis. Blood measures full-band, low and high-frequency energy at 10 ms intervals. The host supplies quarter-beat boundaries from the same grid as Motion, including tempo changes. [Blood](engine/repeats.blood) integrates each interval, rejects quiet, half-empty and overly uniform candidates and compares the varying bands with normalized correlation. Each band contributes 30% from its overall contour and 70% after removing its average one-beat pattern. This reduces accidental matches on a common drum pulse. The search compares recent candidates plus a bounded index of earlier windows with similar energy contours.

For each eligible return, the best qualifying earlier candidate wins. Returns cannot overlap each other or become source material. One source can have many returns. A displayed percentage is the similarity of these features. It has no calibrated probability interpretation. Repeating rhythms can match even when the notes differ, and a changed arrangement, a shifted downbeat or an inaccurate tempo can hide a reprise. Use a smaller step for finer alignment. The search covers the first 65,536 complete beats and up to 1,024 returns. Missing or insufficient evidence leaves the authored choreography intact.

### Playback

`engine.refrains(score)` gives the immutable pairs for the current scan. `from`, `at` and `beats` are beat coordinates or durations. `sourceStart`, `sourceEnd`, `start` and `end` are seconds. The intervals include their start and exclude their end. `engine.recallAt(seconds, score)` returns null outside a return. Inside, Blood maps the current beat offset back to the original and supplies `sourceBeat`, `phase` and the visual `weight`. The host converts that beat back to `sourceTime`. The smaller distance to either edge, divided by fade and clamped to 0–1, drives the quintic curve `mix * t³ * (10 - 15t + 6t²)`.

Motion evaluates every voice, pose, abstraction and coupling at source time. At partial weights WebGL renders each pose with its own depth test and dissolves the two colour images. The preview also reads original acoustic features for the rig. The live Stage keeps current audio, manual inputs and feedback history running. Authored style weights and Milk cue controls follow the dissolve. Seeking or editing the score recomputes the pose directly. There is no video buffer or recorded screen history.

Takes captures key 1–9, beat and pressure. Phrases use the original beat offsets even when the return is at another tempo. Gesture gain and mode are independent of visual mix and fade. A take is limited to 256 taps over 256 beats. Playback calls the available pads in the current bank. A changing live-cut bank may give the same key a different sound. A saved take holds only the relative events. Loading a recording clears the association and an imported take requires an explicit source choice. Scheduling uses the Web Audio clock and stops on a seek, pause or disarm. Replayed taps never feed back into the recording.

### Native interface

[The Blood parser](engine/refrain.blood) extends the compile transaction to 1,976 doubles for scores with Refrain. With evolution, use the larger record above. Slots 1969–1975 hold span, step, threshold, mix, fade, recorded (0 or 1) and gain. Clear the scratch record before reuse. Earlier scores keep their existing layout. `mleko_repeat_bins` accepts three planar f32 feature streams and fractional f64 hop boundaries and writes interleaved f32 bins. `mleko_repeat_find` writes f64 triples of source beat, return beat and similarity, returning the number of rows plus one. `mleko_recall_at` writes three doubles for beat, weight and phase. A native return of zero indicates invalid input or an inactive interval. See the [adapter](src/repeats.mjs) and [round-trip tests](tests/refrain.test.mjs).

## Score imports

A complete score may select one **stage**, one **weave** and one **scene**, in any order. Write the import declarations directly after the opening brace, before other statements. The filenames use relative POSIX paths and the `.mleko` extension. Existing scores need no export declarations. They must compile independently, including the parts the parent does not select.

```mleko
score "Two views" {
  import stage from "./Ice.mleko"
  import weave from "./Taffeta.mleko" with (threads: 104)

  bind ring.bend <- field.sideEnergy * 2
  bind ring.ripple <- pearls.pulse
}
```

| Role | Contribution | Optional override |
| --- | --- | --- |
| `stage` | Track, stem, note and hit streams, surface, pitch bank, listener, performance handlers, dance and show | `with (lines: 64)` sets 24–144 whole grooves |
| `weave` | Stereo field, fabric, fabric bindings, passage bank, discovery, pins and monitor actions | `with (threads: 104)` sets 24–144 whole threads |
| `scene` | Milk preset, entity templates, actors, composites, swarm or choreography and conductor | `with (buildup: spindle)` redirects the first morph in the named section. The section must be buildup, breakdown or drop and contain a morph. Its target must be an available Entity or solo. |

The stage owns the shared Track. Without an explicit stage, a scene supplies its own stage. A standalone weave uses its own Track. The linker connects track and surface inputs by type even when their local names differ. Other selected bindings keep their declared names in one scope. Duplicate names are errors. There is one shared performance plan. The entry authors its own Signal declarations, envelope and Stage or Milk bindings. An imported score's signal wiring stays local to that score.

The entry can supply `discover` and contiguous `place` directives directly after the imports, before its other declarations. Changing a profile or moving a pin in Weave writes these local overrides. A local pin shadows an inherited pin on the same key. Removing the local pin restores the inherited one. To remove an inherited pin permanently, edit its source file. Each discovery profile replaces the three weights together.

### Load from disk or memory

Run `node tools/check.mjs Moire.mleko` from the kit. The CLI reads only reachable local files, resolving each path against its own importer. A missing dependency fails even if the player contains a bundled score with the same name. The entry directory is the project root. Nested references may use `..` within that root. URLs, absolute imports and paths that escape it are rejected. The loader also checks resolved filesystem paths. Each project permits 32 files including the entry, up to 512 KiB per UTF-8 source and 2 MiB in total. The assembled score must also fit one score, with 16 KiB available after removing Milk data. Import directives use the Blood token limit of 80 UTF-8 bytes including quotes per quoted path.

```js
import { readFileSync as read } from 'node:fs';
import { makeEngine } from './src/engine.mjs';
import { loadProject } from './tools/project.mjs';

const engine = await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const project = loadProject(engine, 'Moire.mleko');
const plan = engine.compile(project.source, project);
if (!plan.ok) throw Error(plan.message);
console.log(plan.imports, plan.rows, plan.weave.threads, plan.routes.targets);
```

For an in-memory project pass `{ filename, files }` as the second argument to `engine.check` or `engine.compile`, or as defaults to `makeEngine` in the third argument. The map or object `files` holds normalized project-relative filenames and UTF-8 text decoded to strings. `engine.imports(source, filename)` lists direct imports for loaders. A successful plan exposes an immutable list of the project's import edges. `engine.link(source, settings)` checks the project and returns assembled source for inspection without installing it. Recompile the entry with fresh files to pick up changes.

### Compiler boundary

1. [Blood's import parser](engine/modules.blood) reads the import prelude, validates roles and options, and returns quoted path spans through `mleko_imports`. [The host](src/modules.mjs) resolves a bounded local dependency graph, reports cycles and checks each dependency once in a transaction.
2. [Blood's score parser](engine/score.blood) assigns each top-level statement to a role as it checks declarations and handlers. The two pluck overloads belong to different banks. `mleko_inspect` returns the typed statement index alongside the ordinary plan. The host maps byte offsets through entity and Milk lowering back to the original files.
3. The host assembles selected spans, reconnects the shared track and surface, applies explicit overrides and keeps physical source ranges. A final `mleko_compile` checks the combined scope and resolves the signal program and actor targets. Only the accepted entry replaces the live plan. There is no file I/O or dependency resolution in the render loop.
4. Diagnostics in imported files include `file`, one-based `line` and `column`, and the UTF-16 `offset` in that file. `rootOffset` identifies the entry's import to highlight. Editors keep the small source file for saving. The imported Milk program retains its original bytes. Typed register inputs are applied both before and after the frame equations, so the active shader and shape batches see the routed value.

`mleko_imports` takes three pointer/count pairs for UTF-8 header bytes, 22 u32 values and diagnostic bytes. The table starts with the edge count. Each seven-word row gives role (1 stage, 2 weave, 3 scene), directive start, path start, path end, option key start, option value start and directive end. `mleko_inspect` extends the six arguments of `mleko_compile` with a u32 table pointer and count. The table starts with a row count followed by pairs of byte offset and group tag, ending at the score's closing brace. Both exports return zero on success or a one-based error position. The player supplies 512 diagnostic bytes and room for 512 statement rows. The final plan keeps the original ABI v3 or v4.

## Scene studio

[Scene editor](src/scene-editor.mjs) opens from the same studio as the patch canvas. JavaScript supplies the visual tools and the existing entity and cue front ends. Blood/WASM supplies the shared compiler and native transition clock. The original scores are unchanged. The new WASM binary also accepts Track.genre inputs.

* [Entities](src/scene-entities.mjs) indexes entity declarations and actor bindings by their physical UTF-16 ranges along the scene import chain. The hierarchy collapses repeated instances to the declaration that made them. Insertions keep the file’s line endings. A preview of an uncast entity includes its definitions and dependencies without committing a new actor to the score.
* [Cues](src/scene-cues.mjs) maps each section to the linked start pose, beat offsets, targets and argument spans. The first imported morph can have a separate target in an outer file. Pair checks prevent overlapping explosions and orphan returns. When a removal or retarget would strand an entry binding, the editor offers a separate confirmation to update both declarations.
* The editor stages a proposed set of physical files and calls the existing whole-project check before changing any shared text. Scene undo and redo travel across all files of a single edit. Applying, resetting or editing in another view invalidates stale history. The canvas is rebuilt from the current source, including the actual linked cast. Loading a project requires no saved diagram.
* [Preview](src/scene-preview.mjs) uses a WebGL 2 canvas, the existing Stage assembly and choreography shaders with camera and selection hooks, and separate GPU buffers. A second colour attachment records the visible part index. The geometry tree maps that index back through nested repeat and group declarations. Selection is available on visible custom geometry in Solo. Built-in actors expose their supported parameters. Mesh arrays, lathe profiles and nested use definitions remain available in Code.
* [The engine](src/engine.mjs) keeps per-score native preview data in a WeakMap. The preview loads it into a dedicated scratch slot and calls the same cue evaluator with the checked draft. This keeps the active render slots and section arrangement intact. Sequence and Agents use a simulated kick, bass and air envelope. Motion uses the recording’s pulse, bass and brightness when the analysis is available. It omits the Stage feedback, Milk and audio layers. Applying a change restores the real inputs on Stage.
* [The rehearsal clock](src/scene-clock.mjs) converts a section or event trace into the same section map used by [the musical arranger](src/choreography/structure.mjs). An isolated section begins on the declared start actor. A run inherits the actor and abstraction left by the preceding event. Closely spaced events compress the cues to fit the gap. A longer gap holds the final pose.

### Adaptive 3D motion

[Orbit](Orbit.mleko) is the runnable entry. A project can add one lead `motion(surface)` block to a scene that has a section-driven `choreograph` block. The scene can be imported. Put the motion keys in the entry, just like the style keys. This keeps the same scene reusable across different arrangements. The surface must match the one in `choreograph`. Targets must be named `Entity` bindings. An actor from a local template or an imported scene can appear exclusively in motion. The existing limit of eight distinct actors covers the whole cast.

```mleko
motion(ring) {
  at 0beat show(halo)
  at 1phrase morph(bloom, over: 2bar, twist: -0.75)
  before drop(1) by 4beat abstract(to: 0.97, over: 3beat)
  at drop(1) explode(into: shards, count: 144, spread: 1.32, over: 2beat)
  at drop(1) abstract(to: 0.04, over: 1beat)
  after drop(1) by 6beat reassemble(halo, over: 2bar)
}
```

All five actions accept the same [adaptive anchors](#adaptive-anchors) as style keys. This includes seconds, beats, bars, phrases, and a specific or last buildup, drop or breakdown with a signed beat offset. Coordinates can appear in any source order. The `grid` in `styles` applies to both. Without it the defaults are four beats per bar, eight bars per phrase, detected tempo and automatic origin. Select **Beat grid** in Motion or Blends to edit the same grid. A standalone scene with motion can also use `styles { grid(beats: 3, bars: 6, origin: 0s, tempo: 120bpm) }` alone without a genre signal. Only style mixes require a genre binding.

| Action | Lane | Behaviour |
| --- | --- | --- |
| `show(actor)` | Shape | Cut immediately to the actor and clear the swarm. |
| `morph(actor, over: D, twist: T)` | Shape | Blend to the target using smoothstep and a signed twist between −2 and 2. |
| `morph(actor, over: D, twist: T, momentum: carry)` | Shape | Preserve the current velocity vector at the redirect and land at rest. `momentum: reset` explicitly requests the original smoothstep behaviour. |
| `explode(into: actor, count: N, spread: S, over: D)` | Shape | Send 8–2048 members into flight with spread 0.2–2.5. Hold in flight until the next shape key. |
| `reassemble(actor, over: D)` | Shape | Gather the current population into an actor. A partial flight returns from its current value. With no flock present, transition to the target. |
| `abstract(to: A, over: D)` | Abstract | Fade independently from the previous value to A in [0,1]. Zero is solid, one is fully abstract. |

Each duration D is a positive decimal up to 256 with unit `beat`, `bar` or `phrase`. The duration is measured by integrating the tempo grid. Fractional duration and offset values are supported. An onset at `drop(1)` marks the first instant of the transition. To land on that drop, start the transition earlier by its duration.

Each lane follows the existing section sequence and signal bindings until its first active key. After that, explicit keys take precedence on that lane and hold their result. The initial reference pose comes from the declared scene start. Use `at 0s show(...)` to take control from the first audio sample. The Stage's manual abstraction slider remains an override. The Milk conductor receives the resulting phase, flight and abstraction.

There are at most 64 motion keys in total, independent of the style key limit. At equal times within 10 ns, the last source statement on the same lane wins. Missing occurrences, leads before the recording and positions over 24 hours stay inactive. Keys past the current recording are retained. The next valid key interrupts the previous one. The Shape lane carries the complete blend forward.

The [visual timeline](src/motion-editor.mjs) edits [physical source ranges](src/motion-source.mjs) in the entry. Click a block to see the transition in progress. **Go to start** seeks to the exact onset. Drag a block to change the musical coordinate or its section offset. Drag its right edge to change duration, retaining the unit. Arrow keys move the selected key, Shift moves by a bar and Alt bypasses pointer snapping. Drop an actor onto a shape block to retarget it. Use the Key list for coincident or inactive statements. **Source** selects the complete statement. Returning from Code with the caret in a motion statement selects that key. Invalid text leaves the applied project intact.

The Motion viewport shares the native pose evaluator with the Stage. Its camera, shader composition and independent silent playhead are for inspection. With **Audio** enabled, Play seeks the recording to that preview position and follows its clock. A file dropped in Motion is decoded and scanned locally. Its audio and metadata permissions stay out of the exported score.

### Redirecting a moving shape

Overlap ordinary `morph` keys to steer a live blend toward any declared member of the cast. This excerpt from [Continuum](Continuum.mleko) uses four beats per bar and four bars per phrase.

```mleko
motion(ring) {
  at 0beat show(halo)
  at 1bar morph(bloom, over: 5bar, twist: 0.62)
  at 1phrase morph(iris, over: 2bar, twist: -0.78)
}
```

| Beat | halo | bloom | iris | Moment |
| --- | ---: | ---: | ---: | --- |
| 4 | 100% | 0% | 0% | First morph begins |
| 16 | 35.2% | 64.8% | 0% | The new key takes over |
| 20 | 17.6% | 32.4% | 50% | Halfway to iris |
| 24 | 0% | 0% | 100% | Iris holds |

[Blood](engine/motion.blood) evaluates the outgoing key at the new onset. Let `w` be the vector of weights there. At fraction `p` through the new duration, `q = p²(3 − 2p)`. Multiply every weight by `1 − q` and add `q` to the new destination. This includes any weight the destination already has. Repeat for further interruptions. The upper limit is the existing eight cast slots. The actors continue animating while their shares change. An explosion carries the current blend into flight. Use `show` for a deliberate cut.

For the original easing, twist starts at the outgoing twist when a blend is active. The arc is `sqrt(clamp(2 × (1 − sum(w²)), 0, 1))` using the current weights. This recovers the original two-actor envelope. The [particle shader](src/choreography/flow.vert) combines positions and colour at matching surface addresses, applying the organic bend in stable cast order. Trails use a second clock sample up to one beat earlier, bounded by the last cut. A seek reconstructs both samples from the score. The pose is continuous at the change of target. Each new easing curve starts at rest, so its velocity can change. The Milk inputs `morph` and `cuePhase` track the selected destination and current key respectively. They can reset when the key changes.

### Carrying momentum

The incoming morph determines how to turn. In [Momentum](Momentum.mleko) the initial curve matches Continuum. Twelve beats later the iris takes over while the lotus is still gaining weight.

```mleko
motion(ring) {
  at 0beat show(halo)
  at 1bar morph(bloom, over: 5bar, twist: 0.62)
  at 1phrase morph(iris, over: 2bar, twist: -0.78, momentum: carry)
}
```

The optional argument follows `twist` in a `motion` morph. Its two values are unquoted identifiers. Without a dynamics declaration, omitting it is equivalent to `momentum: reset`. Newly created morphs in the visual editor start with `carry`. On the demo grid, the redirection is beat 16 and the new deadline is beat 24. A reversal can keep moving toward the former target briefly, slow to zero and turn back.

The evaluator reconstructs the full trajectory from the score on every seek. For each interrupted key it samples all cast weights and their signed derivatives, including twist and any existing flight. A carried morph resolves both musical endpoints on the recording clock, then uses elapsed **seconds** between them. The outgoing rate of a beat-based key uses the tempo immediately before the interruption. This retains speed even on a tempo marker. A tempo change inside a carried key adjusts the deadline. The other lanes retain their existing musical timing.

For a carried component with initial value `w`, velocity `v`, destination `g`, duration `D` and elapsed time `t`, use the following equations.

```text
p     = clamp(t / D, 0, 1)
d     = t / sqrt(1 + (k t)²)
q     = p⁴ (35 − 84p + 70p² − 20p³)
x     = w + d v
value = (1 − q) x + q g
rate  = (1 − q) v / (1 + (k t)²)^(3/2) + 140 p³ (1 − p)³ (g − x) / D
```

`k` is the greatest ratio of speed to remaining distance along each component's current direction. Stationary components contribute zero. Bounds are [0,1] for weights and flight and [−2,2] for twist. One common bound keeps the outgoing vector intact. The travel function has unit slope at zero and cannot reach beyond the first boundary. The curve inherits both value and derivative at takeover, arrives with zero velocity, and keeps the shares normalized. Acceleration may change. The fourth-order endpoint also brings the square-root arc to rest.

Scores using carry use the smooth arc `sqrt(4 × sum(w² × (1 − w)))` throughout. It matches the original two-actor arc, with no saturation corner for three or more contributors. The trail samples up to 360 ms earlier and respects hard cuts. The GLSL renderer wraps each static particle angle before adding time to preserve small changes at high particle IDs. The velocity guarantee concerns the authored morph. An intentional `show`, a different audio input, a separate abstraction key, per-key Milk controls or a discontinuous rig expression can still change the picture independently.

In **Motion**, overlap the shape blocks. **Blend** shows each entity's share in its ink colour. The arrows in the cast show the sign of the individual rates. The %/s readout is the sum of positive share derivatives in percentage points per second. It measures the rate of transfer between actors. **Lead-in** seeks two beats before the selected key. Choose **Go to start** to inspect the exact turn.

### Continuous dynamics

See [Dynamics.mleko](Dynamics.mleko) for one track and [Ensemble.mleko](Ensemble.mleko) for three. Use one optional `dynamics` statement before any keys in a motion or voice block.

```mleko
motion(ring) {
  dynamics(inertia: 0.76, damping: 0.32, spring: 0.82, acceleration: continuous)
  at 0beat show(halo)
  at 1bar morph(bloom, over: 5bar, twist: 0.62)
  at 1phrase morph(iris, over: 2bar, twist: -0.78, momentum: carry)
}
```

All three numeric controls take values from 0 to 1, rounded to the nearest thousandth. Increasing **inertia** slows the spring and maintains incoming motion longer. Increasing **damping** shortens the follow-through and reduces oscillation. **Spring** changes the amplitude of the oscillation. The only acceleration mode in this version is `continuous`. Omit the declaration to restore the previous behaviour. A morph in a dynamic track inherits these settings whether momentum is omitted or set to `carry`. Explicit `momentum: reset` opts out on that key. The dynamics statement can stay in source when there are no morphs.

[The Blood evaluator](engine/motion.blood) samples the current value, velocity and acceleration at the exact incoming onset. The continuation for elapsed time t is `x + v d + a d² / 2` with `d = t / sqrt(1 + (kt)²)`. This has the original first and second derivatives at zero. A common travel bound keeps the actor shares nonnegative and normalized, twist within ±2 and flight within [0,1]. A damped sinusoid shifts the phase inside a smooth beta(6,6) curve. Its sixth-order endpoints let the blend land at rest, including the square-root arc. The clock resolves deadlines in seconds through tempo changes, so each pose can be reconstructed from a seek.

Continuity applies to the morph parameters. Separate changes to audio, abstraction, camera, shaders, a hard cut or the onset of an explosion can change the image. This is a bounded response curve with an authored landing time. It does not simulate collisions or gravity.

### Ensemble voices

After the lead block, declare up to three additional voices in the project entry. Every voice uses the same scene, musical grid and roster of up to eight named entities. Each has up to 64 keys, its own optional dynamics and independent shape and abstraction lanes. The overall 16 KiB native program budget still applies.

```mleko
voice(luna, x: -0.74, y: 0.27, size: 0.35, coupling: 0.48) {
  dynamics(inertia: 0.35, damping: 0.24, spring: 0.95, acceleration: continuous)
  at 0s show(iris)
  at 1bar morph(shards, over: 2bar, twist: -0.7)
  at 2bar morph(bloom, over: 2bar, twist: 1.4)
}
```

Names are unique. The lead surface name and `lead` are reserved. Header arguments are ordered. X and Y range from −1 to 1 around the centre of the frame. The long axis turns vertical in a portrait canvas. Size is 0.1–1. The lead scales to 0.64 when it has companions. Optional signed coupling ranges from −1 to 1 with a default of zero. Positive draws each pair together, negative pushes them apart and zero leaves them at home. Either voice's blend arc or flight can activate the interaction. The response is proportional to the separation and shared according to squared sizes. Coincident homes have no separation to act on. Choose sizes and margins to keep the desired parts inside the frame.

[The host](src/ensemble.mjs) maps voice headers to source ranges and projects each body into its own motion program with the shared cast. Blood checks all programs before the proposed edit is installed. [The native placement function](engine/ensemble.blood) takes input rows of six doubles (x, y, size, coupling, arc, flight), writes x, y and size per row and returns the voice count or zero on error. The scene and Stage render the voices through a shared 3D assembly. The lead drives Milk controls and the Stage caption. Inspect `plan.voices` for secondary plans. `engine.motionAt(seconds, plan)` includes all poses in `ensemble`, ordered lead first. Passing a secondary plan selects that voice’s readout without moving the others.

### Portable takes

[Takes](src/takes.mjs) is a Stage performance file separate from the score. A UTF-8 `.take.json` contains exactly `format` (the string `mleko.take`), `version` (1) and `events` (an ordered array). Each event contains only `beat` (0–256), `key` (whole number 1–9) and `pressure` (0.01–1). Equal beats are allowed. The editor displays level in percent. Files are limited to 64 KiB and 256 events. Unknown fields and invalid values are rejected before replacing the current take.

Recording starts at the first valid played pad. Replay starts on an upcoming beat using the current Pearl or Dot bank, including across source loops. Blood supplies the destination beat map. The browser schedules existing local slices on the Web Audio clock. Playback skips unavailable cuts or events more than 60 ms late. Pause, seek, bank changes and score replacement stop a take. The take keeps pad gestures only. The project ZIP and take are saved separately. Camera moves, editor changes, audio, file paths and tags are absent.

### Rehearsing agent events

With a valid Scene open, choose **Agents** and use **Load trace**. The local [example](examples/Agent-run.json) can also be supplied by a trusted script in the page.

```js
// at is an absolute beat in this rehearsal, starting at zero.
mleko.agents.load([
  { at: 0, agent: 'Planner', event: 'start' },
  { at: 8, agent: 'Builder', event: 'tool' },
  { at: 20, agent: 'Reviewer', event: 'finish' }
], true)

// Start a separate single-event preview immediately.
mleko.agents.emit({ agent: 'Builder', event: 'tool' })
```

| Event | Musical response |
| --- | --- |
| `start` | buildup |
| `tool` | drop |
| `finish` | breakdown |

The second argument to `load` enables autoplay. The default is paused. Each call replaces the previous run. A single immediate event begins from the score’s start pose. Use a trace for continuity between events. Supply 1–256 events with strictly increasing finite beat values up to 65,536. Agent labels must be 1–64 characters. Uploaded JSON is limited to 128 KiB. Only the beat, event and label are used. Select the corresponding lane to change that event’s visual response in the score.

This is a local preview API. There is no agent service connection, credential handling, command execution or remote ingestion. Events share one chronological sequence and one stage. Concurrent agent lanes and event bindings in the DSL itself are future extensions. Neither the run nor labels are written to score files.

[Entity tests](tests/scene-entities.test.mjs) · [Cue tests](tests/scene-cues.test.mjs) · [Clock tests](tests/scene-clock.test.mjs) · [Renderer tests](tests/scene-preview.test.mjs) · [Author and reload](tests/scene.py) · [Agent replay](tests/scene-events.py) · [Cross-file editing](tests/scene-cues.py) · [Picking and layout](tests/scene-layout.py)


## Patch editor

The entry's UTF-8 source and its imports are the persistence format. The graph lives in the offline host and uses the existing Blood/WASM compiler. The original score files and existing v3/v4 record layouts remain compatible. Track.genre extends the accepted Signal expressions.

1. [The studio](src/studio.mjs) owns one shared draft. Switching from text to canvas flushes a pending source check. When a file fails, the canvas clears the stale connections and offers to return to the exact source location.
2. [Port discovery](src/patch-ports.mjs) reads the names in the checked, linked scope. It includes the stereo properties, passage bank events and indexed pulses, available surface controls, the actual cast and writable Milk registers. The scene conductor reserves its own registers. The roles come from the compiler’s import records.
3. [Source mapping](src/patch-source.mjs) locates top-level `let … : Signal` and `bind` statements in the physical entry. Each operation has UTF-16 ranges for the expression, references, numeric coefficients and actor argument. The host skips nested geometry, comments, strings and Milk program bodies. It never writes the expanded program to disk. A targeted edit splices only its selected range. A full replacement intentionally replaces the whole expression, including comments inside it.
4. [The graph model](src/patch-model.mjs) checks the source and socket types, blocks forward references and cycles, and submits the proposed text to `engine.check` with the rest of the project. A failure leaves every draft file unchanged. Only a successful preview reaches the shared editor. The existing apply action compiles and installs the whole project. Signal math and cast resolution continue to run in Blood.
5. [The canvas](src/patch-canvas.mjs) uses DOM controls and SVG cables. The diagram is regenerated from the current revision, including edited dependencies and import swaps. It records source snapshots for graphical undo. Moving or zooming the view never edits a score. A read-only meter samples the latest Stage snapshot at 10 Hz. The graph adds no audio engine or second render pipeline.

The original Moiré exposes 20 source controls and 31 writable destinations including 24 available Milk registers. Its three Signal declarations and eight bindings draw 22 connections, including two Entity arguments. The helper also supports a file serving more than one import role. Shape definitions, choreography internals and embedded shader code remain text-editable.

For test coverage, see the [source](tests/patch-source.test.mjs), [port](tests/patch-ports.test.mjs) and [graph](tests/patch-model.test.mjs) suites. The offline checks exercise [a cable-to-code round trip](tests/patch.py), [visual editing controls](tests/patch-tools.py) and [authoring a four-file ZIP and playing it](tests/patch-performance.py).

## Studio projects

[Score studio](src/studio.mjs) edits an entry and the unique files reached by its imports. The files are ordinary scores. The project needs no manifest or new DSL syntax. The host resolves the entry as the one selected score that reaches all the others. The current score and the draft are separate. A failed check returns a source-mapped diagnostic and leaves the performance unchanged.

[The draft model](src/drafts.mjs) is available in Node and in the offline host. The following example changes only the stage reference and writes a new four-file project. Run the snippet in a Node ES module from the kit root.

```js
import { readFileSync as read, writeFileSync } from 'node:fs';
import { makeEngine } from './src/engine.mjs';
import { createScoreDraft } from './src/drafts.mjs';
import { createScoreArchive } from './src/archive.mjs';
import { loadProject } from './tools/project.mjs';

const engine = await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const project = loadProject(engine, 'Moire.mleko');
const options = {
  filename: project.filename,
  files: { ...project.files, 'Lacquer.mleko': read('Lacquer.mleko', 'utf8') }
};
const plan = engine.compile(project.source, options);
const draft = createScoreDraft(engine, project.source, options, plan);
draft.swap('Ice.mleko', 'Lacquer.mleko', 'stage');
const preview = draft.check();
if (!preview.ok) throw Error(preview.message);
console.log(plan.repeats, preview.repeats, preview.rows); // 5 3 64
writeFileSync('Moire-Lacquer.zip', createScoreArchive().pack(draft.project()));
```

- `draft.edit(path, text)` and `draft.reset(path?)` change the in-memory draft. `draft.changed()` returns its edited paths. `draft.snapshot()` returns source and compile options with all candidate sources. `draft.project()` checks the draft and returns only reachable files for export. The UI flags edits to detached files before committing or saving.
- `draft.choices(path, role)` checks potential replacements in the available file set. The host iterates `draft.candidates` over separate event-loop turns. It shows only files that satisfy the full project, including its local bindings and overrides. Each direct import can be swapped independently. For a file used in two roles, specify the role. Nested files can be edited directly.
- `engine.imports(text, filename, true)` requests UTF-16 `start` and `stop` indices inside the path quotes from Blood’s byte spans. A swap replaces that range alone. The emitted path is relative to the importing score. The standard two-argument API still returns role and path.
- Studio rechecks after edits and before apply. `engine.check` uses preview buffers, and only the accepted `engine.compile` switches the current record. The studio stores one previous applied snapshot for undo and redo. An applied edit to a dependency shadows its library version only in this project. New project loads cannot overwrite pending changes.
- [The archive reader](src/archive.mjs) accepts a single ordinary ZIP of UTF-8 `.mleko` files. It checks paths, duplicate entries, local headers, CRCs, data bounds and decompressed sizes. ZIP imports must resolve inside the archive before extra library choices become available. Folder names and original source bytes are retained. The format supports stored files and native raw Deflate decompression. Encrypted archives, links, multi-disk ZIPs and ZIP64 are unsupported. Limits are 4 MiB compressed archive size, 128 directory records including folders and files, 1024 bytes per path, 32 scores, 512 KiB per score and 2 MiB of source in total. The writer uses stored entries and fixed timestamps. No audio, textures, executable code or undo history are added to the ZIP.

## Compile a self-contained score

```js
import { readFileSync as read } from 'node:fs';
import { makeEngine } from './src/engine.mjs';

const engine = await makeEngine(read('dist/mleko.wasm'), JSON.parse(read('assets/track.json')));
const text = read('Duet.mleko', 'utf8');
const candidate = engine.check(text);
if (candidate.ok) {
  const plan = engine.compile(text);
  console.log(plan.kind, plan.rows, plan.weave.threads);
}
```

The example prints `hybrid 52 92`. Each self-contained score goes through the same WASM export. Checking validates the host programs as well as native types, without installing a runtime. Compiling commits after all stages succeed. A failure returns `{ok:false, message, offset, line, column}`. The offset is a zero-based UTF-16 index into the submitted editor string. Lines and Unicode code-point columns are one-based.

The single engine instance owns its live plan, the native kernels and independent allocation regions. The host refreshes borrowed views after memory growth. Treat native output views as temporary. Copy values for longer storage. A Weave-only commit clears the active stage slots. Stage plucks then return an empty list and stage rendering requires another Stage-capable score.

## Language boundaries

1. [Milk core](src/milk/core.mjs) handles the typed Milk catalogue, lossless archives, property values and program text. [Entity lowering](src/entity/score.mjs) resolves template bodies, parameter expressions, geometry, section cues, solo expansion and conduct expressions. The resulting program preserves source order, names and mapping to the original document. Internal `@preset`, `@template`, `@actor`, `@timeline` and `@conduct` records carry references through lowering. User-authored source cannot inject these records.
2. [Blood](engine/score.blood) parses each lowered unit in its own lexical scope. One [Kind enum](engine/types.blood) distinguishes the concrete generic instantiations and lexical bindings. A name enters scope after its initializer. Handler-local aliases, clips and return streams leave scope on block exit. A Track can be shared. There can be one of each bank type. Units distinguish beats, time in seconds or milliseconds, and whole sample positions.
3. [The compiler export](engine/lib.blood) writes a complete versioned record. Both sets of requirements must be satisfied when a program requests both capabilities. The host links scene data and validates any Milk shaders and equation programs. The Blood VMs execute equations and shader operations on the native path. Existing WebGL and SIMD rendering paths remain available.
4. [The player](src/unified.js) applies the record to the selected view and suspends the other view. The isolated frames share a compiler and main WASM memory through their parent. A view change inside Duet reuses the plan. Audio decoding, file access, Web Audio scheduling and presentation stay in the browser.

The raw WASM entry accepts the **lowered** program. For complete files such as Phantom Midway, use `makeEngine` or `tools/check.mjs` so host-side blocks are processed and linked. Documents are bounded to 512 KiB, the native program to 16 KiB, names to 80 UTF-8 bytes and simultaneously live bindings to 48. The type set covers the current DSL. Adding new primitive types or operations requires a compiler change.

## Two pluck overloads

| Type | Legal uses |
| --- | --- |
| `Memory<Pitch, Mark<Clip>>` | Indexed by a note pitch. `on pluck(dots) as mark` binds a `Mark<Clip>`. `echo` yields an `Event<Return>` for audio returns and surface ripples. |
| `Memory<Passage>` | `discover` ranks local passages and `place` pins sample offsets. `on pluck(pearls)` and `on hold(pearls)` control playback and monitoring. |
| `StereoField` and `Fabric` | A fabric's width and fold bind to side energy, mid energy or level from an analysed Track. |
| `Surface`, `Entity` and `Composite` | A surface receives pressure, pins and ripples. Actors can be built in or instantiated from templates. Composite forms feed the swarm. |
| `Milk.Preset` | The property catalogue has a separate Milk domain. A preset can feed a stage and typed conduct connections. |

For a negative example, change `monitor(pearls, mode: stereo, loop: true)` to `monitor(dots, mode: stereo, loop: true)` in Duet. The compiler points to `dots` and reports `Expected Memory<Passage>, found Memory<Pitch, Mark<Clip>>`.

## Track genre

Each Track has two families of read-only scalar signals. `song.genre` represents the effective visual mix after the user's choices. `song.audio` describes the recording even when its visual style is locked. Replace `song` with the actual Track name from the selected Stage. Unknown members and bare namespaces are compile errors. All eight inputs lie in 0–1. The four visual weights sum to one.

```mleko
let grid : Signal = song.audio.pulse * 0.7 + song.audio.bass * 0.3
let fire : Signal = 1 - grid
bind backdrop.q11 <- grid
bind backdrop.q12 <- fire
```

[Alloy](Alloy.mleko) is a complete example using no genre inputs. [Prism](Prism.mleko) instead routes the four effective weights to its composite, morph and swarm. The programs use the same recordings, measurement windows and scene. [The compiler](engine/signals.blood) emits normal typed inputs and [the VM](engine/modulation.blood) evaluates them alongside the pearl envelopes. `plan.routes.genre` and `plan.routes.audio` are present only when their respective controls are used.

| Track member | Live slot | Opcode 1 operand | Interpretation |
| --- | --- | --- | --- |
| `genre.other` | 24 | 20 | Neutral material, Prism q13 |
| `genre.trance` | 25 | 21 | Flower and mist, q10 |
| `genre.techno` | 26 | 22 | Grid, q11 |
| `genre.metal` | 27 | 23 | Fractures, q12 |
| `audio.pulse` | 28 | 24 | Strength of the periodic onset pattern |
| `audio.bass` | 29 | 25 | Low-band power share |
| `audio.width` | 30 | 26 | Side power share |
| `audio.brightness` | 31 | 27 | High-band power share |

### Acoustic analysis

[Discovery](weave/src/discovery.mjs) supplies 7 columns per hop from [the feature extractor](engine/features.blood). The new native export `mleko_infer_style(rowsPtr, rowsLen, hopsPerSecond, dstPtr, 8)` takes up to 1600 rows of f64 values. The actual hop rate is the sample rate divided by the rounded hop in samples. One window is centred at each whole second plus the exact end time. The radius is three seconds, clipped at both ends. The same decode and feature pass serve pearl discovery. 

[The Blood estimator](engine/style.blood) compares roughly 20 ms RMS levels with the preceding 50 ms across four bands. It measures periodicity of the resulting onset envelope over candidate pulse rates of 84–190 BPM. It combines regularity with side power, bass, midrange sustain and brightness. Silence, very short clips, weak evidence and isolated hits favour Neutral. It returns 8 for a valid window, with the eight scalars in the table's order. It returns 0 for rejected input. The output is a heuristic visual control. It does not provide calibrated genre probabilities.

[The signal provider](weave/src/bank.mjs) interpolates adjacent estimates with smoothstep using absolute time. `styles` contains the keyframes. `styleAt(seconds)` returns a repeatable snapshot at the requested time. The [mixer](src/genre-profile.mjs) removes excluded styles and normalizes the automatic and authored palettes separately. Empty palettes resolve to Neutral. An optional score timeline processes the acoustic mix before the mixer interpolates from the manual palette to that result with coefficient `follow`. Exclusions apply again after the timeline. The top strip uses the same mapping at 1440 display positions.

### Style choreography

An entry score with a binding that uses `Track.genre` may include one non-empty `styles` block. The binding can reference the field through a Signal. The examples below refer to the imported track named `song`. See [Cascade](Cascade.mleko) for the complete score.

```mleko
styles {
  at 0s mix(trance: 0, techno: 0, metal: 0, neutral: 1, amount: 0, curve: smooth)
  at 12s mix(trance: 3, techno: 1, metal: 0, neutral: 0, amount: 1, curve: hold)
  on buildup mix(trance: 1, techno: 0, metal: 0, neutral: 0, amount: 0.6, attack: 4beat, release: 1beat)
  on drop mix(trance: 0, techno: 2, metal: 3, neutral: 0, amount: 1, attack: 0beat, release: 8beat)
  on breakdown mix(trance: 1, techno: 0, metal: 0, neutral: 4, amount: 0.9, attack: 2beat, release: 4beat)
}
bind backdrop.q10 <- song.genre.trance
```

| Field | Type and bounds | Playback |
| --- | --- | --- |
| `at`, `before`, `after` | Elapsed seconds, musical coordinates or relative section times | Up to 64 keys total. The sound supplies the mix before the first key. The last key continues to the end. |
| `trance`, `techno`, `metal`, `neutral` | Relative numbers from 0 to 100, at least one positive | Normalized to sum to one. Neutral drives `genre.other`. |
| `amount` | Ratio from 0 to 1 | At a key, 0 follows the acoustic mix, 1 uses the specified weights. A reaction overlays the keyed result using this ratio times its envelope. |
| `curve` | `smooth`, `linear` or `hold` | The left key selects smoothstep, linear interpolation or no change up to the next key. Both endpoints mix against the sound at the current time. |
| `on` | `buildup`, `drop`, `breakdown` | Each optional rule runs on every matching detected section until the next section or track end. |
| `attack`, `release` | 0 to 64 beats each | Smooth fade in from the start and out before the end. A zero value is immediate. Short sections compress both ramps proportionally using the local tempo. |

Arguments are required in the shown order. Decimal literals have a ten-character limit. The existing total score and compiler limits also apply. The [section detector](src/choreography/structure.mjs) supplies boundaries using the scene sensitivity, or 1 when absent. A section can drive a style even when no 3D cue listens to it. Missing sections leave a reaction dormant. Time keys stay at their authored seconds when the recording changes.

The [visual editor](src/blend-editor.mjs) and [source map](src/blend-source.mjs) work on the entry file of imported compositions. Each gesture proposes a local text edit, checks the entire linked project and updates the same draft as Code. Reordering keys moves their statements while retaining surrounding comments and spacing. A 50-step visual undo history is local to that edit session. Text edits, project changes and resets invalidate it. Saving packages the checked sources. There is no separate timeline file.

### Adaptive anchors

[Relay](Relay.mleko) is a complete example. A musical coordinate describes elapsed time since beat zero. `at 0beat` is the first pulse and `at 1bar` is the start of the second bar. Section occurrences count from one. The editor uses **First** for `(1)`, **Number** for an explicit ordinal and **Last** for `(last)`.

```mleko
styles {
  grid(beats: 4, bars: 4, origin: auto)
  at 0beat mix(trance: 0, techno: 0, metal: 0, neutral: 1, amount: 1, curve: smooth)
  at 2bar mix(trance: 4, techno: 1, metal: 0, neutral: 0, amount: 1, curve: smooth)
  at 1phrase mix(trance: 0, techno: 2, metal: 1, neutral: 0, amount: 1, curve: linear)
  before drop(1) by 4beat mix(trance: 1, techno: 0, metal: 0, neutral: 4, amount: 1, curve: hold)
  at drop(1) mix(trance: 0, techno: 1, metal: 4, neutral: 0, amount: 1, curve: smooth)
  after breakdown(last) by 2beat mix(trance: 1, techno: 0, metal: 0, neutral: 1, amount: 0.8, curve: smooth)
}
```

| Coordinate | Limits | Resolution |
| --- | --- | --- |
| `at Ns` | 0–86400 | Absolute seconds from recording start, independent of the grid. These must stay strictly increasing relative to other second keys in the file. |
| `at Nbeat`, `at Nbar`, `at Nphrase` | 0–86400, including fractions | Beat zero plus N units through the tempo map. Bar length is in beats. Phrase length is in bars. |
| `at drop(2)`, `at buildup(last)` | Ordinal 1–1024 or `last` | Start of the specified detected section. The three section names also include `breakdown`. |
| `before drop(1) by Nbeat`, `after drop(last) by Nbeat` | N greater than zero, up to 1024 | Walk backward or forward in beat space, including across tempo changes. A zero offset is written with `at`. |
| `on drop` and other reactions | At most one per kind | A recurring envelope layered over the key sequence for every matching section. |

The optional grid comes first. Omit it for 4 beats per bar, 8 bars per phrase, automatic pulse origin and detected tempo. The explicit form accepts 1–16 whole beats per bar and 1–64 whole bars per phrase. For a known downbeat and fixed tempo write `grid(beats: 3, bars: 8, origin: 0.25s, tempo: 128bpm)`. Origin accepts 0–86400 seconds or `auto`. The optional tempo accepts 20–400 BPM. Omit the tempo to restore detection. Grid overrides affect style keys and adaptive 3D motion. The recording, detected boundaries and independent Sequence and Agents rehearsal clocks remain intact.

The [scan](src/choreography/structure.mjs) estimates pulse phase from recurring onsets and tracks sustained tempo changes in Blood's listener output. It does not infer a time signature or identify a chorus. A missing phase estimate defaults to zero. A missing tempo defaults to 120 BPM. Use the confidence and **Set here** controls to align an ambiguous pulse by ear.

[Blood](engine/grid.blood) resolves typed anchors into seconds per score and scan. The [host](src/style-clock.mjs) sorts a private playback copy, preserving the original statements. Curves interpolate between resolved seconds. If two coordinates land within 10 nanoseconds, the later statement wins. An unresolved occurrence, a lead before the start, or a time beyond 24 hours stays inactive. Keys that are beyond this recording but within the time limit remain visible in the shaded area and can shape interpolation toward them. A recording change resolves the same source again. **Inactive** cycles through keys that may need attention. Use **Source** to locate any of them.

### Consent and session controls

Metadata is off at initialization and on every different accepted recording. Only explicit opt-in starts the [local genre reader](src/genre-tags.mjs). It uses at most 2 MiB over 256 random-access slices, with a 4096-byte field limit and up to 32 values. Audio decoding still reads the file and technical format headers. The first recognized genre can nudge the acoustic portion towards that style by `0.15 * min(1, 3 * rawWeight)`. A missing, unsupported or excluded tag has zero influence. The hint is applied after exclusions. Locks have zero acoustic influence and ignore all tags. Revocation clears tag text immediately, stops subsequent slice requests and invalidates late results. The permission is held for the exact File object, including when switching between views.

The host exposes `mleko.genre` with `audio`, `weights`, `active`, `styles`, `follow`, `base`, `tagsEnabled`, `detected`, `raw`, `format`, `pending` and `influence`. Use `select('auto')` to follow audio, `select('metal')` to lock, `setFollow(0.55)` for a 55% acoustic blend and `exclude('trance', true)` to remove one material. `reset()` restores the starting settings, including tags off. A project ZIP contains the DSL only. Mixer preferences stay with the page. A score cannot grant itself access to metadata.


## Signal expressions

[Moire.mleko](Moire.mleko) is a complete linked score. For a smaller exercise, insert this block in [Ice](Ice.mleko) immediately after the declaration of `ring`. The result, [Thread](examples/Thread.mleko), compiles to a Stage with Taffeta analysis and nine playable pearls, without a separate Weave view.

```mleko
let stereo : StereoField = analyse(song)
let gems : Memory<Passage> = remember(song, keys: 9, length: 2s, fade: 5ms)
discover(gems, beats: 1, transients: 1, width: 1)
envelope(gems, release: 900ms)

let pull : Signal = stereo.sideEnergy * 2 + stereo.level * 0.4
bind ring.bend <- pull
bind ring.twist <- (1 - stereo.correlation) * 0.5 - gems.narrow
bind ring.ripple <- gems.pulse + gems[3].pulse * 0.2
```

A Stage can use Track inputs, a stereo field or a passage bank independently. Add the complete Fabric and monitor declarations from [Duet](Duet.mleko) to offer a Weave view. Keep only one instance of each bank type and one field. An unlinked Fabric retains its original width and fold grammar.

[Blood](engine/signals.blood) resolves names, checks properties and emits one forward-only program. Each `Signal` holds a unitless scalar. It can reuse any earlier Signal. Use decimal literals from 0 to 32, parentheses, unary minus, multiplication, addition and subtraction. Multiplication binds more tightly than addition and subtraction. Beats, samples and durations belong in typed arguments such as `release`. Expressions allow up to 16 levels of recursion. All bindings together allow 192 instructions. Each intermediate result is bounded to ±10,000. A routed score needs an audio source and at least one Stage destination. Each destination has a single writer, including across `conduct` and `bind`.

| Input on an already declared value | Meaning |
| --- | --- |
| `Track.genre.trance`, `.techno`, `.metal`, `.other` | Four continuous style weights. See [Track genre](COMPILER.md#track-genre). |
| `Track.audio.pulse`, `.bass`, `.width`, `.brightness` | Local acoustic measurements, independent of style. |
| `StereoField.sideEnergy`, `.midEnergy` | Fraction of the recording's power in the Side and Mid components. Both return zero in silence. |
| `StereoField.level`, `.correlation` | Stereo RMS clipped to 0–1, and left/right correlation from −1 to 1. |
| `Memory<Passage>.pulse` | Strongest active envelope, between 0 and 1. |
| `.beat`, `.transient`, `.widen`, `.narrow` | Strongest envelope in that discovery category. |
| `.manual` | Strongest envelope from a pinned passage or the latest manually played pearl. A manual strike also feeds the selected key and the overall pulse. |
| `.key`, `gems[1].pulse` … `gems[9].pulse` | Strongest key divided by 9, or zero when idle. Each indexed pulse is independent. A manual strike wins a tie. |

[Weave](weave/src/bank.mjs) measures an 80 ms window centred on the recording playhead, shifted inside the file at the edges or shortened for a shorter file. Values describe the recording before the monitor mix and one-shot voices. Discovery supplies timestamps in seconds from decoded sample positions. A transient can fall inside its audible passage. Pinned and fallback passages trigger at the passage start. Blood evaluates a smooth cubic release from each event's absolute age, so seeking to a position gives the same automatic controls each time. The release defaults to 850 ms. `envelope` sets it from 50 ms through 5 s. A played key uses the Web Audio clock and decays while the main transport is paused. Overlapping audio voices share the most recent manual trigger.

| Destination | Bounds and behaviour |
| --- | --- |
| `Surface.bend`, `.twist` | −1 to 1. Deform the same Blood mesh in Grooves and the layered view. |
| `Surface.ripple`, `.opacity` | 0 to 1. Ripple around the active key. Bind opacity to show the mesh over Milk or Swarm. |
| `Surface.morph(entity)`, `.scatter(entity)`, `.abstract` | 0 to 1. Require choreography. Use entities already in its cast. |
| `Milk.Preset.q1` … `.q32` | −32 to 32. Require a conductor. Bind a free register, and let the Milk equations or shader read it. |

The choreographer blends the routed amount into a hold or a transition towards the same actor. A scripted morph keeps its target until complete. A scripted flock retains its membership. An additional scatter outside a scripted flock launches 96 instances of the selected actor. At zero influence the authored sequence resumes its exact pose. Reducing motion suppresses these visual routes and preserves the controls and sample playback.

The JS API `engine.modulate(seconds, field, points, manualKey, manualAge, genre, audio)` accepts a family name or a complete normalized mixture as `genre` and four optional acoustic observations as an `audio` object. The defaults are Neutral and zero measurements. It returns one snapshot for the playhead or `null` on unlinked scores. Pass it to `engine.mesh(columns, snapshot)` after `engine.frame(sample)`, and in `{time:seconds, modulation:snapshot}` for `engine.swarm` and `plan.milkRuntime.controls`. See [the integration tests](tests/composition.test.mjs) for full examples, including active plan preservation after a failed edit.

## WASM ABI v4 for linked scores

The compiler takes the same arguments as v3. Supply 1328 doubles for a general client. A 720-slot linked buffer remains valid for scores without a styles block. An unlinked score still writes just the original 96 slots. For linked programs, slot 0 is 4, the 0x04 capability flag denotes signal routing (values 5 or 7), and the previous section offsets remain unchanged. A Stage with a passage bank uses the Weave data slots even when it has no separate Weave view. The host exposes this subset as `plan.analysis`.

| Slots | Contents |
| --- | --- |
| 96–101 | Signal format 1, instruction count, zero-based morph and scatter actor slots, release in seconds, passage-bank flag |
| 102–140 | One-based output register indices, zero for unbound. Order is bend, twist, ripple, opacity, abstract, morph, scatter, q1 through q32. |
| 141–143 | Reserved |
| 144–719 | Up to 192 triples of opcode and two operands. Opcodes 0 through 5 encode literal, input, add, subtract, multiply and negate. Instruction operands reference zero-based earlier registers. |

[The VM](engine/modulation.blood) exports `mleko_modulate(programPtr, 624, livePtr, 32, outPtr, 41)` with f64 slices. Slots 24–31 are described under Track genre above. A legacy 25-slot call uses a whole style ordinal in slot 24, ordered other, trance, techno and metal. A 24-slot call selects Neutral. Both supply zero acoustic measurements. The program starts at plan slot 96. Live input holds Side power share, Mid power share, level and correlation, then nine pairs of age in seconds and kind, then manual age and key. Negative ages mean pending or absent. Kinds 0–5 mean generic, beat, transient, widening, narrowing and manual. Manual key zero disables the live trigger. The VM returns 41 on success and writes the 39 controls, strongest pulse and one-based key. A rejected program or invalid observation returns zero and leaves the output untouched. The mesh accepts the original 24 motion values or an extended 28 with bend, twist, ripple and key.

### Optional style program

Clear slots 720–1327 before reuse. A grid for a motion-only scene can use slots 1324–1327 with zero style rows. Slot 720 holds the row count, followed by nine doubles per statement in source order. The 624-double routing slice still ends at slot 719. Each row stores kind, coordinate, four weights in source order, amount, curve (0 linear, 1 smooth, 2 hold) or attack, then release or signed offset. Kind 0 is absolute seconds. Kinds 1–3 are recurring buildup, drop and breakdown rules. Kinds 4–6 select beat, bar and phrase. Kinds 7–9 select buildup, drop and breakdown anchors, with zero occurrence meaning last. Slots 1324–1327 hold beats per bar, bars per phrase, origin seconds (−1 for auto) and fixed tempo (0 for auto). A zero beats-per-bar slot means no explicit grid.

`mleko_style_resolve(programPtr, 1 + 9 * count, clockPtr, clockLength, outPtr, count)` accepts the compiled rows starting at slot 720. The clock contains origin, beats per bar, bars per phrase and initial BPM, then ordered triples of seconds, active BPM and kind (0 tempo only, 1–3 section start). On success, the return value is the row count. The output holds resolved seconds in source order or −1 missing, −2 before start, −3 beyond 24 hours, −4 recurring reaction. Failure returns 0 without writing. `mleko_grid_position(clockPtr, clockLength, value, mode)` converts seconds to signed beats in mode 0 and beats to seconds in mode 1. Its error sentinel is −1e30. The JS interface is `engine.styleTimeline(plan)` with immutable entries and `beatAt`, `secondsAt` and `tempoAt` methods.

[Blood](engine/blends.blood) exports `mleko_style_at(programPtr, 1 + 9 * count, seconds, kind, elapsedBeats, durationBeats, inputPtr, 4, outputPtr, 4)`. Pass the sorted seconds-only keys and recurring rules from the resolver, with an updated count. Skip this call for an empty result. Use kind 0 and zero timing outside sections. The two normalized vectors use VM order **other, trance, techno, metal**. Success returns 4. Invalid input returns 0 without writing. Pass the mixed result to the existing modulation VM. The host offers `engine.styleSections(plan)` and `engine.blendAt(seconds, weights, plan)` for a checked draft or, by default, the current plan. The mixer applies opt-in hints beforehand and manual faders and exclusions afterward. The separate `Track.audio` measurement lanes remain unchanged.

### Optional motion program

Allow 1969 f64 slots for motion alone, 1976 with Refrain or 2012 with evolution in either ABI, clearing the scratch record before reuse. Slot 1328 is the count, followed by 10 doubles per key. Each row has anchor kind, coordinate or occurrence, signed offset, action, actor index, duration, duration unit, twist or abstraction, action payload and spread. For explosions the payload is the population. For morphs it is 0 for omitted momentum, 1 for carry, and 2 for reset. For morphs the spread slot is zero without dynamics. With dynamics it holds 1 + I + 1001 D + 1002001 S, where I, D and S are the three controls in integer thousandths. Other actions require zero payload. Actions 1–5 are show, morph, explode, reassemble and abstract. Units 4–6 are beat, bar and phrase. [Blood](engine/motion.blood) validates all references and resolves lexical entity identities to indices.

* `mleko_motion_resolve(program, clock, output)` takes pointer and length pairs. The program starts at its count. The clock uses the same layout as the style grid. Success returns the key count, with three output doubles per key in original order giving start seconds, signed beat and duration in beats. Negative seconds −1, −2 and −3 indicate missing, early and late.
* `mleko_motion_at(program, resolved, beat, initialActor, initialAbstract, output)` accepts the two input slices, three scalars and an output slice. For a buffer of 14–21 doubles it returns 14. These fields hold source, target, phase, flight, member, count, spread, twist, arc, shape key index, shape progress, abstraction, abstraction key index and abstraction progress. Missing indices are −1. With capacity for 22–32 doubles it returns 22, appending eight actor weights in cast order. Unused slots contain zero. In a morph, phase is the current destination’s share. Source is a single label. Use all eight weights to reconstruct an interrupted pose. A buffer of 33–42 doubles requests 33 values. Slots 22–29 give the eight signed weight rates, 30 gives the twist rate, 31 the arc rate and 32 the flight rate, all per beat. Capacity for 43 or more requests 43 values. Positions 33–40 contain actor accelerations, 41 contains twist acceleration and 42 contains flight acceleration in units per beat squared. Invalid inputs return zero.
* `mleko_motion_at_time(program, resolved, clock, seconds, initialActor, initialAbstract, output)` supplies the grid as an additional input slice. Frame lengths and offsets match the beat evaluator. Rates are per second and accelerations per second squared. Use this entry point for recordings with tempo changes.
* [The host](src/motion-clock.mjs) caches per checked score and scan. Use `engine.motionTimeline(plan)` for the immutable timeline and `engine.motionAt(seconds, plan, signals)` for a deterministic pose. Once a shape key is active, the host exposes the cast-sized arrays `weights`, `velocity` and `tailWeights` in `plan.motionActors` order. The cue also exposes `twistVelocity`, `arcVelocity` and `flightVelocity` per second. The applied score is the default. Changing the recording invalidates the resolved tables without changing the source or recompiling the module.

## WASM ABI v3 for unlinked scores

`mleko_compile(inputPtr, byteCount, planPtr, doubleCount, textPtr, textCapacity)` takes UTF-8 and writes 96 f64 slots on success. Provide a text buffer of at least 81 bytes, preferably 512. The return value is zero on success or the one-based UTF-8 byte position on failure. The NUL-terminated text holds the title or diagnostic. An invalid document or undersized buffer leaves the plan untouched.

| Slots | Contents |
| --- | --- |
| 0–3 | Version 3, capability bits (1 Stage, 2 Weave), Stage offset 4 and Weave offset 67 |
| 4–66 | 63-slot Stage record, beginning with version 1 |
| 67–95 | 29-slot Weave record, beginning with version 2, including placement and discovery byte spans |

Unused sections are zeroed. The host copies the Stage section to a separate live buffer and decodes the Weave section into immutable values. Old standalone 63- or 29-slot compiler clients must use the new adapter.

## Regression evidence

Run `node tests/parity.mjs` to compare a sequence of instrument switches against a fixture captured from the separate original projects. The comparison covers sampled mesh and pin outputs, note returns and live cuts, layered Midway poses, scene geometry and Milk controls, Weave passage discovery and monitor matrices. It checks deterministic outputs at the chosen inputs. The Chromium screenshots are separate visual evidence. No frame-rate or pixel parity claim follows from these checks.
