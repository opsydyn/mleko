# Safeguard recording internals

## Failures and timing

The AudioWorklet receives protected stereo from the same programme tap as the meter. Each sample pair becomes six PCM bytes. A live Safeguard run lends the worklet 64 buffers of approximately 125 ms each. The recorder returns each buffer after its checkpoint closes. This bounds in-flight audio to about eight seconds. Backpressure beyond the pool stops the take. Long-term storage remains proportional to the length of the recording.

A checkpoint belongs to a unique take in the browser's origin-private file system. The first checkpoint covers two complete buffers. Later checkpoints cover eight or the final partial group at STOP. A single writable file holds a header, JSON edits and audio. The private file becomes visible with its new contents at close. CRC32 covers both the payload and PCM to detect accidental damage. A sequence number, identity and cumulative sample count protect against missing, reordered or exchanged files. A separate end record marks a complete take. Every checkpoint is independently readable without it.

Each journal snapshot records the worklet origin, any new device corrections, the changed suffix of transport anchors and the additional control events and stage observations. The scheduler can revise projected future anchors. Each delta therefore includes its replacement offset. The final scene row can be replaced when a second paint lands on the same quantum. Journal deltas never require serializing the entire preceding take on every commit.

On recovery, the Blood/WASM clock validates packet continuity and supplies a WAV or RF64 header. The reader passes the captured source and corrections through the same map finalizer as STOP. Only gestures and scene observations inside the verified sample range contribute to replay. Snapped beat edits and raw sample-addressed moves remain separate. The score archive retains the captured visual settings. Device trim, monitor mute, local motion preferences and Public/Archive choice remain local.

The audio stop watchdog waits up to four seconds for a worklet response. File finalization has its own eight-second watchdog. A late write cannot update the detached run. A missing encoder packet or an encoder backlog of over 180 pictures rejects the live output. The linked take can still feed the deferred renderer. A crash before the first checkpoint or loss of the browser profile cannot be recovered. The uncommitted tail can exceed one second under storage stalls.

## Storage policy

An estimate uses the current sample rate × 6 bytes, 64 KiB/s for logs, and another 2.7 MB/s for live video and overhead. Space for a second exported copy is extra. The browser reports origin quota and usage, which may lag or differ from physical free space. No fixed gain in recording duration is promised.

| Estimated remaining bytes before reserves | Action |
| --- | --- |
| Less than 32 MiB at arm | Block recording and suggest freeing space |
| Less than 96 MiB while live video is requested | Defer video and prioritize audio, gestures and stage measurements |
| 16 MiB or less while recording | Request STOP and report an early end |
| Estimate unavailable | Report unknown capacity and rely on the writer's actual acknowledgements |

The estimates are refreshed at arm and approximately every two seconds while recording. A real quota error can occur before a poll. Recovery always checks the last valid prefix. The folder uses Web Locks for a single writer, shared readers and exclusive deletion. Object URL downloads pin the take or movie temporarily across replacement. The separate movie cache cleanup can only claim a Safeguard file after its lock is released.

## Audio and visual outputs

The programme chain prints master gain, compression and ceiling once. Take replay joins the listening bus downstream. At the device rate the signed 24-bit values convert exactly to float32. At another device rate a bounded windowed-sinc converter uses one continuous source phase across scheduled blocks. The programme tap excludes private headphone cue and monitor controls. The final safety mute covers the full physical output.

The OS accessibility preference controls the monitor. The user selects movie motion before REC, and the tape freezes that choice. Full motion can flash. Still output forces quiet music inputs, a fixed beat and no projected modulation. The mode controls are not a certified flash detector. The current session format can replay older mixed-motion takes.

The public MKV strips the complete score attachment and replaces its directory while retaining the encoded media and seek points. Archive keeps the source. A recoverable audio/gesture journal is separate from the live movie spool. A recovered movie is newly rendered and may have different encoded pixels or file bytes.
