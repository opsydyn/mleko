# Continuous performance

## Replacing a track

A decoder stages the incoming file without retiring the current deck. Each asynchronous step checks the deck job and linked pass. An invalid file, superseding drop, stop or restart cannot silently publish a partial replacement. At commit the transport checks eligibility again. A playing deck, live crossfade, scheduled launch, unresolved cue or headphone cue can block replacement. A landed handoff can release the silent outgoing deck even if its underlying clock is still advancing.

The active voice retains its queued PCM, stretch overlap, launch schedule and integrated playhead. Only the outgoing voice retires. The checked Carbon score supplies the next transition with a runtime leader and follower. The leader's local beat drives its section grid. A beat offset carries automation across the boundary and a short timestamp history covers late controller messages. Cues, loops and controller mappings still address physical decks. A new track starts paused at zero. Choose its cue before starting it.

The original Blood/WASM module and score grammar are unchanged. The JavaScript host stages files, manages cache and clock lifetimes, prepares the runtime view of the checked score and journals replacements. Existing Blood kernels perform onset, key and phrase analysis, separation, pitch-preserving stretch, adaptive transition and gesture calculations.

## Memory

A native-rate, mono or stereo RIFF/RF64 WAV of at least 45 seconds can be read directly in two-second pages. Supported encodings are signed PCM16, PCM24, PCM32 and float32, including equivalent extensible WAV headers. The source cache holds eight pages. Scanning, chroma, waveform, separation and ordinary forward play prefetch local slices. An unexpected cold seek can synchronously read a local Blob page and regenerate missing stems, so a seek can cost more than an ordinary render. If local slice reads are unsupported the player tries browser decoding.

For other supported formats, including compressed audio, the browser still decodes a complete source. A long source uses streamed stems in either case. The first pass computes a sparse restart index and four 100 Hz level envelopes. On demand the original separation kernel rebuilds overlapping windows into a cache of 28 tiles of 11,264 samples each. Three stereo stems are stored. Harmony is reconstructed from the dry signal and the other stems.

| Retained audio data per long stereo deck | Bytes |
| --- | ---: |
| Native WAV source cache | 6,144,000 |
| Separated PCM cache | 7,569,408 |
| Level envelopes per second | 1,600 |
| Restart state per tile | 8 |
| Waveform peaks, maximum | 14,400 |

These are PCM and analysis allocations, not a limit on total browser memory. Signal maps, the worklet, scheduler, WASM workspace, imported file handles, session data, movie workers, browser decoding and in-flight reads use additional memory. During preparation both the old and new deck may be resident. Initial analysis still traverses the file. Keep local files available and unchanged through export. Large files remain subject to browser file, duration and storage limits. Single-stem float WAV export uses standard RIFF.

Inspect `mleko.memory`, `mleko.deck(0).pages`, `mleko.deck(0).tiles`, `mleko.transport.stats` and `mleko.take.setList()` in the offline player to see retained bytes, cache activity, scheduled audio and the take's file history.

## Recording and restore

Each successful replacement carries the worklet clock timestamp, deck number, display name and section grid. The recorder applies the same hardware-clock corrections to these entries, gestures and visual snapshots. The player looks up the active source on either side of a seek. It avoids interpolating a grid through a change. The live encoder, deferred export and take monitor read the same timeline.

Safeguard checkpoints in `mleko-perform-v1` contain the initial names and grids and append new changes to the matching stereo journal. Recovery can only replay the committed prefix. Recovered originals are unavailable unless saved in a session. The session slot is `mleko.conductor.perform`. The earlier Safeguard and Continuous slots and take folders remain separate. The temporary movie spool retains Safeguard's shared lock and explicit cleanup protocol.

Portable session versions 1 to 4 still load. Version 5 adds a checksummed manifest outside the fixed header with initial names, source changes, section grids and file references. Current deck files are shared with the take. Unmounted originals are added once per file object. Identical bytes selected through separate file handles may be stored twice. The manifest validates sample bounds, deck IDs, event order and file references. Session restore checks the payloads before changing the live decks and restores the active leader paused. A public movie carries picture and stereo. Use a session to keep source attachments.

## Perform sessions

Unedited recordings retain their existing format. Version 6 wraps the relevant version 3, 4 or 5 payload with a checksummed table of pass corrections. Each correction stores its absolute sample frame, target, level and curve. The recorded clock partitions the table into passes. The editor preserves the underlying automation and stereo data. Its undo history stays in memory. Removing all corrections restores the original format.

On new recordings the stage stores the resolved balance in its existing mix field and marks the observation with flag 16. A newer manual touch takes effect at its own sample. After a Hold or Return, the next stage observation reflects the resolved mix. A deliberate pass correction can override that value until the next movement. Earlier stages with no flag still follow the recorded gesture.
