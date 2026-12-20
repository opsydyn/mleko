# Mleko for Mac

Proposed 13 December 2026 · [Architecture](../adr/0035-mac-player.md) · [Renderer measurements](../reviews/2026-12-13-mac-renderer.md)

**The first test is listening to an album with the app window closed.** Add a music folder from Finder, start track one while indexing continues, close the window, skip from the keyboard and reopen on the correct track. Quit, disconnect the network and return tomorrow. The collection, stars, queue and position should still be there.

## What belongs on the Mac

Give the Mac a quiet library view and a dedicated Now Playing view. Keep live mixing, Rack and the existing MilkDrop library on the web. The Mac should earn a place beside them through fast local access, continuous listening and a picture that stops drawing when hidden.

```text
  Mleko               ‹  ›     Tracks                 Search ⌘F     Queue
 ┌───────────────┬─────────────────────────────────────────────┬──────────────┐
 │ On This Mac   │   Title            Artist    Album    Time  │ Up Next      │
 │   Tracks      │ ▶ Afterglow                            …    │              │
 │   Albums      │   Night Current                        …    │ Queued songs │
 │   Artists     │                                             │ in play order│
 │   Starred     │                                             │              │
 │ Playlists     │                                             │              │
 │ + Add Folder  │                                             │              │
 ├───────────────┴─────────────────────────────────────────────┴──────────────┤
 │ [sleeve] Title · Artist     Previous   Play   Next     ───●────   Volume  │
 └───────────────────────────────────────────────────────────────────────────┘
```

- **Library.** Start with Add Folder and a Finder drop target. Show playable tracks as they appear. Use system typography, sidebar, resizable columns, standard selection, contextual menus and a collapsible queue. Preserve selection and scroll position during scans. Selection never interrupts the current song.
- **Transport.** Return plays the selection, Space toggles outside text fields, ⌘F focuses search. Offer Play Next, Add to Queue and Reveal in Finder. Drag to reorder, with keyboard and menu equivalents. The highlighted playing row and the selected rows have different meanings.
- **Now Playing.** Click the sleeve to expand into artwork, Mleko’s illuminated transport and an optional audio-reactive picture. Keep the controls accessible with motion disabled. A compact player shares the same session. Avoid a second audio graph or a second copy of the queue.
- **System behaviour.** ⌘W closes the window. Dock reopen restores it. ⌘Q stops playback. Test [system media commands and Now Playing](https://developer.apple.com/documentation/mediaplayer/handling-external-player-events-notifications) with another player present. Respect headphone disconnects, sleep and output changes. Never surprise the listener with sound from a new route.

## Delivery plan

### 0. Prove the boundary

Timebox the first experiment to five engineering days. Start on one Apple Silicon Mac. The [upstream 0.8.5 manifest](https://github.com/tanvesh01/effect-swiftui/blob/0.8.5/Package.swift) requires macOS 15. Treat this as an experiment constraint. If macOS 14 support matters, compare the earlier adapter before selecting a release minimum. This is an experiment budget, with no release date implied.

1. **Day 1.** Build a standalone Swift host and one Effect UI screen on upstream 0.8.5. Repeat the [adapter checks](../reviews/2026-12-13-mac-renderer.md) with Mleko’s strict typing. Exercise a native service call, cancellation and a change arriving between snapshot and subscription. Share the Swift session and controls with a tiny Swift-only comparison screen. No child process or network dependency at runtime.
2. **Day 2.** Pick two local tracks and exercise play, pause, seek, next and automatic advance. Close and recreate the entire view during playback. Confirm that a media key works with no window and a late load cannot replace a newer choice.
3. **Day 3.** Seed SQLite with 50,000 synthetic tracks. Compare a 100-row Effect table with a registered native table fetching pages directly. Measure rapid search, scroll and sort while playing. Include a real folder scan separately.
4. **Day 4.** Add a small native seek control, system Now Playing and a switchable visual load. Record Instruments traces for both shells on the same host. Test window close during a scan, device change during seek and twenty reopen cycles.
5. **Day 5.** Repeat the measurements in release builds and listen through the transitions. Test keyboard navigation and VoiceOver. Record failing cases, native code needed, bridge payload sizes and the decision in the proposed ADR.

**Decision.** Continue with Effect UI if the listening loop and budgets below hold. If only the table or scrubber misses, isolate that control in AppKit and repeat. If minimal Effect screens still stall while the same Swift-only screen passes, reconsider the renderer. If both fail identically, investigate the shared host before changing UI technology.

**Alternative if we want to remove Swift.** Run a separate [Effect GPUI](https://github.com/utopyin/effect-gpui) trial using the same screen logic, ordered 50k fixture and queue scenarios. Compare one page against one changed selection. Measure script work during scrolling and bytes rebuilt per commit, then check system menu commands, VoiceOver, Finder drops and media keys with the window closed. Record which operations require a custom Rust host. Use [Effect Rune](https://github.com/just-be-dev/effect-rune) if isolating the JS thread is the deciding factor. Keep renderer timings separate from audio comparisons when engines differ.

### 1. Make a real folder dependable

Use [read-only security-scoped folder bookmarks](https://developer.apple.com/documentation/security/accessing-files-from-the-macos-app-sandbox). Resolve on reopen, refresh stale bookmarks and balance access for active scans and playback. Ask to relink when permission lapses. Skipping an unreadable file must leave the rest usable. Never upload, move, retag or delete originals. Removing a folder forgets access.

- Keep an incremental SQLite catalogue in Application Support with indexed search, stable order and a unique tie-breaker. Scan in cancellable batches away from the UI. Reconcile changed folders on launch and after file notifications. Limit concurrent tag reads and thumbnail decoding. Cap and evict derived artwork.
- Persist a source UUID per root and an opaque track ID. Follow a rename on the same volume when file identity is reliable. Keep absent drives marked offline. Treat a different recording at a reused path as new. Require an explicit match for ambiguous moves or duplicates. Keep the [source-qualified key](../adr/0016-music-source.md) for stars.
- Keep listener changes separate from the rebuildable index. Test durable star and playlist writes against the [listener reducers](../../apps/playground/src/listener.ts) and reopen after a forced exit. Store queue entry IDs, order, cursor and a periodic position checkpoint. Rebuild a deleted index without orphaning listener IDs by retaining the identity mapping alongside durable state.

**Exit test.** Disconnect a drive partway through indexing, quit, reconnect under another mount path, then rename a song and replace a different one. Verify correct stars, no duplicates from rescanning and no automatic reassignment to a replacement. Test MP3, FLAC, WAV, AAC and ALAC fixtures, including corrupt tags. Publish only the formats that pass.

### 2. Finish the listening experience

Add Albums, Artists, playlists, queue editing and compact mode. Pre-schedule adjacent tracks. Test gapless playback with a continuous reference split across two lossless files, then measure codec padding and sample-rate changes separately. Report format limitations. Reconcile the playhead after [engine configuration changes](https://developer.apple.com/documentation/foundation/nsnotification/name-swift.struct/avaudioengineconfigurationchange). Include built-in output, USB and Bluetooth, with explicit recovery when a device disappears.

### 3. Give the player its own picture

Start with one recognisable Mleko scene inspired by Afterglow in a native Metal view. Feed it timestamped post-mix analysis through a fixed-capacity buffer. Drop stale pictures under load. Pause drawing when hidden, on request or with reduced motion. Show artwork on graphics failure. Validate mute, seek and drift against [audio-sync evidence](../../verification/audio-sync/RESULTS.md) and the [roadmap](../../ROADMAP.md). A Metal scene demonstrates the experience. MilkDrop compatibility needs a separate preset and shader study.

### 4. Extend the collection

Offer explicit, read-only Mleko server and Navidrome sources after offline listening works. Use [listener credentials](../adr/0019-who-is-asking.md) with native entry and opt-in Keychain storage. Compare adapter responses with the web fixtures. Test pagination beyond the web adapter’s first page, range support, stalled bodies, revoked keys, deleted or reused IDs and cancellation. Keep local search and playback available throughout. Decide offline downloads, eviction, listener sync and conflicts separately.

## Proposed performance gates

These are starting targets for the first review. Only the [headless table experiment](../reviews/2026-12-13-mac-renderer.md) has run. Use a release build on a named reference Mac with the same output, sample rate, display and fixtures for each comparison. Publish raw runs and p50, p95 and worst values. Separate cold launch, warm cache, background scan and active visualisation.

| Test | Target to investigate |
| --- | --- |
| Existing 50k catalogue on internal SSD | First usable rows within 1 s of cold launch. Warm query to correct visible rows within 100 ms p95 including debounce. |
| Local audio on built-in output | Prepared Play to first non-silent rendered buffer within 50 ms p95. Selected local track to first rendered sound within 200 ms p95. Record physical output separately. |
| Interaction under scan and playback | Input to visible response within 50 ms p95. At 60 Hz, at least 95% of scrolling frames within 16.7 ms. Investigate any main-thread stall over 100 ms. |
| Continuous playback | Zero unexpected gaps, repeats or underruns in an initial 30-minute stress test. Before release repeat for two hours while scanning, switching views and seeking. Check recorded output against a known signal. |
| Footprint and energy | Compare a short track and a two-hour file. No memory growth proportional to duration. After 20 window cycles, one player and no retained closed surfaces. With the picture hidden, zero submitted visual frames. Compare idle and playback energy with the Swift control. |

Use signposts from command receipt to scheduling, first output buffer and first visible update. Collect at least 30 runs per latency case and label smaller samples. Follow the [browser benchmark](../../apps/playground/bench/README.md) for fixture choice. Its estimated sound timing and a physical capture answer different questions. Keep the browser gate independent.

## Scope of the next change

If approved, start with phase 0 only. Propose `apps/macos` for the Swift host and TypeScript views, a renderer-independent screen module and an isolated pinned adapter. Add a macOS check for Swift tests, Effect UI model tests, a single-runtime bundle and the closed-window listening scenario. Keep web dependencies, browser behaviour, server routes and deployment unchanged. Decide distribution and signing after a clean-Mac test, before a public build.
