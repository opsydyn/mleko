# A native Mac player with Effect UI

Proposed on 13 December 2026. Review on 20 December 2026 or when the [first listening test](../plans/2026-12-13-mac-player.md#0-prove-the-boundary) is available. This records a candidate architecture. No app, dependency or release is approved here.

## Context

Mleko already has a web instrument for performing with music. The Mac opportunity is the player you leave running all day. Drop a folder, play an album before the scan finishes, close the window, change tracks from the keyboard and find the same queue when you return. This should work on a disconnected Mac.

The [web Player](../../apps/playground/src/first-light.ts) has Effect UI controls, a Web Audio deck and a separate [GPU host](../explanation/effect-ui-renderer.md). Its [MusicSource](../../apps/playground/src/music-source.ts) gives us track identity and source semantics. The [streaming design](0032-listening-like-a-streaming-service.md) and [listener log](0015-listener-log.md) describe the web playback and listening history work. Neither a persistent folder catalogue nor a desktop playback session comes for free. The proposed [C++ music engine](https://github.com/opsydyn/mleko/blob/6c6278e94126b90d0321e86503416ea3e5b3be2b/packages/music-engine/README.md) renders offline compositions.

Zecer demonstrates a useful split. Its view logic runs in JavaScriptCore and its adapter creates SwiftUI controls. The [local assessment](../reviews/2026-12-13-mac-renderer.md) also found two limits. The UI runtime ends when its surface disappears, and passing tens of thousands of rows into that runtime has a measurable cost.

## Proposed decision

**Use one sandboxed Swift app with an embedded Effect UI bundle.** Build the bundle with Bun. Test upstream [Effect SwiftUI 0.8.5](https://github.com/tanvesh01/effect-swiftui/releases/tag/0.8.5) first. Zecer’s patched 0.6.0 remains the measured reference. The [ecosystem review](../reviews/2026-12-13-mac-renderer.md#what-changed-upstream) explains the change and the alternatives. Keep the renderer behind small view modules. A developer should be able to test selecting an album, submitting a search or handling a missing track without launching macOS.

| Owner | Responsibilities |
| --- | --- |
| Effect UI in TypeScript | Screen models, messages, updates, commands and subscriptions. Navigation, search and sort intent, selected tracks, queue editing, recovery choices and the visible state of each operation. |
| SwiftUI and AppKit | Windows, menus, focus, accessibility and native controls. Register the track table, artwork, scrubber and visual surface as native views. |
| App-lifetime Swift services | One playback session, committed queue and cursor, audio clock, system controls, file grants, catalogue, listener storage and artwork cache. They survive every window. |
| Audio and graphics | Native audio scheduling and output. A separate optional renderer consumes bounded analysis data. Either the window or the picture can disappear without stopping playback. |

The distinction matters when the last window closes. In Zecer that quits the app. Here, close releases the view and its subscriptions. The session keeps playing and can advance, pause or skip with no JavaScript context. Reopening subscribes to a current snapshot and subsequent changes in sequence. Quit stops the session, saves the position and releases file access. Relaunch restores paused.

### What crosses the boundary

Try [native service calls](https://github.com/tanvesh01/effect-swiftui/blob/0.8.5/src/service.ts) for commands and queries. Validate a small, versioned vocabulary with Effect Schema and Swift Codable against the same fixtures. Keep the handler on the main actor short. Run queries, decoding and indexing elsewhere.

The API is request/response. For changes originating outside the UI, try one cancellable `WaitForChange(afterSequence)` per mounted screen against the app session. Under the same serialisation as writes, return the latest snapshot immediately when newer, otherwise register the waiter. Coalesce intermediate states, bound waits and cancel them on close. Closing a window must never cancel accepted playback. If this loses updates or spins when idle, compare a dedicated event channel before adopting a transport patch.

- Effect sends intents such as `Play(entryId)`, `Seek(sessionId, frame)` and `Move(entryId, beforeId, expectedQueueRevision)`. Every queue occurrence has its own ID so a song can appear twice. Menus and media keys call the same session operations.
- Swift serialises accepted changes. A snapshot carries a sequence, queue revision, current entry, playback state and timestamped position. Apply changes once. On a gap or stale revision refresh the snapshot. Supersede obsolete searches and loads, and reject completions from an earlier session. Subscribe and take the initial snapshot atomically.
- A search returns a query handle, count and selection context. An AppKit table requests bounded pages directly from Swift and emits selected IDs and actions. Bulk play can name the ordered query snapshot. Resolve it before a later search changes the order.
- Pass artwork handles and occasional position anchors. Keep file URLs, bookmarks, credentials, audio buffers, frame data and per-pixel drag events native. A Swift control follows the audio clock between anchors. Committing a drag sends one seek.

Put explicit deadlines and cancellation on host commands. Surface a typed failure and keep the current song playing when a replacement cannot open. The audio render callback must never wait on JavaScript, a Swift actor, disk, a lock or a graphics frame. Preallocate any analysis handoff and drop data when it fills.

### What to share

Keep [source identity](0016-music-source.md), metadata conventions, listener event meanings, queue scenarios and tests portable. Extract pure TypeScript only where both clients can use it. The present `MusicSource` combines queries, cover bytes and an Effect byte stream. Share its track vocabulary first. Give the Mac a separate paged query and playback handle. Keep web `File`, `AudioWorklet`, DOM and WebGPU resources in their current hosts. No web migration is required to start.

For local playback try [AVAudioEngine with AVAudioPlayerNode](https://developer.apple.com/documentation/avfaudio/avaudioplayernode) for scheduling files or segments, seeking and later analysing the mix. Compare AVPlayer on the same files if format handling, energy or transitions disappoint. Treat output latency and [player time](https://developer.apple.com/documentation/avfaudio/avaudioplayernode/playertime%28fornodetime%3A%29) as separate quantities. Verify the sound independently.

## Alternatives and costs

| Approach | Benefit | Decision rule |
| --- | --- | --- |
| SwiftUI and AppKit throughout | Simplest runtime, toolchain and profiling. | Use as the control in the first test. Move individual costly views here first. Revisit the whole UI if even bounded Effect screens miss interaction budgets. |
| Effect UI rendering SwiftUI in process | Native interaction and reusable screen logic. | Preferred if macOS 15 is acceptable. Costs include two languages, schema drift and JavaScript work on the main actor. |
| Official Effect native host | Embed AppKit controls using the [4.2.1 hosted view API](https://github.com/Effect-TS/effect/releases/tag/@effect%2Fui-native@4.2.1). | Stronger if Android becomes a priority. Requires the React Native macOS stack alongside platform services. |
| Effect GPUI or Effect Rune | Keep Effect UI while moving the host and custom rendering to Rust. | Test GPUI first if eliminating Swift becomes a goal. Check large-list transfer, keyboard, VoiceOver and integration with the audio session. |
| Zecer’s additional Bun core over stdio | A separately running Effect service can serve several clients. | Defer until a second independent client needs the same live service. A player already needs Swift resources and would acquire another process to supervise and distribute. |
| WebView shell around the existing Player | Most immediate reuse of the visual instrument. | Keep the browser product available. A wrapper leaves the library, system integration and audio lifetime questions open. |

## Consequences and follow-up

The Mac client gets its own audio implementation and native catalogue. Behaviour can drift from the browser. Use shared fixture expectations, including cancelled loads, missing files and identical track IDs on different sources. Keep a tiny pure Swift control for comparative measurements.

Before adoption, pin matching TypeScript and Swift revisions, check notices and record any required patches. Build independently of the Zecer checkout, check for one Effect copy and re-run strict typing and host tests on upgrades. Keep debug inspection out of release builds. Review the decision after the measured slice, including which native views were necessary and whether maintaining any patches is justified.
