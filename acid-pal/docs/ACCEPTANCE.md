# Acceptance and verification

Run the [Countercurrent checks](phase-3-60.md#reproduce). Verify distinct A/B winners, withdrawals, reviewer filtering, interruptible replies, role selection, two-note breakdowns and the return of the lead. Confirm that Lead Only preserves earlier sessions. Compare every performance sample across native Rust and WebAssembly. Exercise the offline studio and retain the browser timing report separately.

Run the [Afterimage checks](phase-3-59.md#reproduce). Hear both sides, choose, reload the exported journal and verify the actual recorded return. Confirm the same choice with the slots reversed has one vote. Test stale and invalid picks, withdrawal, project isolation, reviewer filtering, live takeover, Forget, allocation-free playback and identical native and WebAssembly prints.

Run the [Second Nature checks](phase-3-58.md#reproduce). Listen for a literal return, three developed returns and the original again. Check that only played returns advance the cycle. Mark both live and stopped passages, reject partial bars and mixed retries, then reopen the History file in a fresh browser. Compare the interior samples against full replay, switch A/B from Moments and History, and verify unchanged history bytes and a stationary working head.

Run the [Long Memory checks](phase-3-57.md#reproduce). Verify a transposed restatement and an intact return after more than eight intervening calls. Check fresh input, holds, pickups, fills, reservations, unsafe slides, bank exhaustion, Forget and disconnection. Confirm that only the recalled rows differ between the paired takes. Test delayed attacks across discontinuous graph frames and keep device underruns, graph jumps and deferred UI updates separate.

Run the [Room to Play checks](phase-3-56.md#reproduce). Compare Space on and off with identical calls, control movements, route and starting order. Verify recurring motifs, held notes, rests, safe slides, a full bank and priority of manual cues. Exercise all 11 mixer lanes and both solo and mute precedence. Check replay overrides, Stop, a lane punch, malformed input and overflow. Compare complete recordings and the native listening prints to WebAssembly. Keep the worklet timing distribution and actual browser delivery counters separate.

Run the [Direct Duet checks](phase-3-55.md#reproduce). Compare monitor onset with the render cursor and learning with the swung grid. Verify held keys across a reply, a stale attack, a late release, an all-off burst, manual intervention, natural end and a stopped replay. Check both pre-mix voices, legacy takes, exported audio and exact native and WebAssembly input replay. Keep physical latency and browser underruns as separate checks.

Run the [MIDI exchange checks](phase-3-54.md#reproduce). Verify swung timestamps, early downbeats, overlapping releases, stale packets, a new call over a pending answer, safe slide entrances, a full bank and manual override. Compare the same call after different playing histories. Match the native print to live WebAssembly from the scripted inputs. Verify opt-in device selection, unplug, Keys, Forget and the saved score in a muted browser. Measure physical controller timing separately.

Run the [Live Evolve checks](phase-3-53.md#reproduce). Use the same backing with sparse and busy fills and compare the next four bars. Check released sweeps, held controls, cross-bar slides, queued replies, full-bank fallback, motif returns and cancellation. Match the highlighted notes to the saved take and verify the history bytes after using a pending route. Compare the live render to native replay and the listening WAV to WebAssembly replay.

Run the [personality evolution checks](phase-3-52.md#reproduce). Compare the native and WebAssembly candidates, match all five controls across every internal join, and confirm the literal motif returns after the breakdown and at the end. Verify a single pending review for the whole span and check that failed drafts leave the source unchanged.

Use the [jam checks](phase-3-20.md#verification) to verify sparse edits, slide seams, one-revision knob curves, complete A/B playback, duplicate alternatives, unchanged retries and an exact return after review. Refuse a stale journal tip even on the same musical head. Check the operator switch across reconnects and keep both the source and the shared handoff undecided.

Run the [full-song proposal checks](phase-3-19.md#verify) on AP-001. Compare a local change at bar 81 to a shared change at all ten uses of pattern 13. Check invalid slides elsewhere in the song, budget the silent warmup, compare the absolute frame counts and require playback of the changed step or automation point on both sides. Edit an unrelated section, restore, and ensure the old plan stays stale. Keep the supplied history undecided.

Use the [review and restore checks](phase-3-18.md#verify) to verify command parity for checkpoints and decisions, rejection of a changed journal on the same head, fresh listening after recovery and an immutable render reference. Compare the full bundle before and after a failed import and a historical audition. Exercise browser and CLI handoff in both directions. Check that restoration retains an existing punch pair and that an older tab cannot overwrite a newer save.

Run the [song history checks](phase-3-history.md#verify) on a fresh directory. Confirm a pending proposal, simulate acceptance on a disposable copy, reopen and restore, and compare the score, scheduled events, MIDI and WAV. Exercise divergent versions with the same score revision, concurrent writers, lost receipts, a restored punch pair and v1/v2 journal imports. The audition copy must remain undecided.

For [3.10–3.15](phase-3-10-15.md), run the long-form score through the live and replay paths offline, then measure wall-clock delivery separately. Check a short proposal on a long song, stale and locked scores, reject, approve and undo, two generations of recovery, a failed import and the live export worker with real buffer transfers. Rebuild the score, check each clip against native MIDI, compare every master and stem sum, and retain all failed timing results.

The [section checks](phase-3-sections.md#verification) compare native and browser copies, phrase downloads and pastes. Exercise undo, malformed input, locked scores, fractional downbeats, gaps, early stops and a crossfade spanning two chunks. Verify that every signed 24-bit stem sample sums to the independently rendered master and that all tracks begin at frame zero. Preserve the distinction between an exact offline render and an uninterrupted live pass.

The [punch checks](phase-3-punch.md#verification) compare monitored and reloaded samples, count callback allocations, test both hand-back cases and verify untouched lanes. Confirm that the two buffers share their context and start time, the source survives a cancelled pass and the browser and CLI write the same downbeat points. A real-time claim requires an actual scheduling policy measurement in addition to the audio and timing checks.

The [automation and timing checks](phase-3-automation.md#verification) cover sparse lane writes, range edits, complete-bar validation, local MIDI timing, sample boundaries and buffered playback. Repeat the same take with synthesis and display updates independently enabled. Keep undersized or substituted browser latencies visible. Record each JACK server and client result, including failures.

The [chain checks](phase-3-chain.md#verification) compare a live order with its prearranged equivalent, including slides over fractional downbeats. Test fill, latch, cancellation, invalid destinations, score locks, capture, replay and early-stop fades. Compare exported audio samples and MIDI bytes with the CLI. The JACK test reports wall-clock errors independently of sample equality.

The [native studio checks](phase-3-performance.md#verification) cover 16-step selection, edits to repeated patterns, lock and slide validation, undo, score export, starting and stopping from opposite windows, and the timing of a web gesture immediately followed by native Record. Compare the saved JSON with the take and compare both WAV exports byte for byte. Check focus, real window switching and Core Audio separately on a Mac.

The [two-window checks](phase-3-dials.md#verification) cover all five native and web controls, interleaved gestures, zero holds, decay endpoints, stale messages, sample-exact replay and two buffer sizes. Physical input, accessibility and Core Audio with both windows active still need a Mac.

The [recording checks](phase-3-takes.md#verification) compare live and reloaded samples, test the saved WAV against the capture, exercise held controls and verify recovery from a full recorder or cancelled export. The [Mac test](phase-3-studio.md#measure-on-a-mac) also needs physical passes in Record and Replay.

The [Phase 3.1 studio checks](phase-3-studio.md#verify-the-build) compare the actual live renderer against the Rust reference at two buffer sizes. They include the browser-to-host protocol on a private Linux null output. The [Mac test](phase-3-studio.md#measure-on-a-mac) covers the application launch, system WebKit and the real output device separately.

See [Phase 2 acceptance](phase-2-acceptance.md) for the automated run, the current evidence and the remaining listening, timing and physical device checks.

First executable milestone: load original pattern, validate structure, mutate reproducibly, play or render, export WAV, send to supported MIDI destination, report measured timing and rendering results. Document any hardware-dependent test that cannot run.

Property tests: transformation invariants, seeded reproducibility, transposition, serialization round trips, event bounds, track locks and revision conflicts.

Audio tests: golden renders with justified tolerances, oscillator frequency, envelope timing, filter response, accent and slide, clipping, silence and offline rendering.

Real-time tests: scheduling jitter, callback duration, underruns, MIDI drift, CPU and critical-path allocations. Publish methodology and actual results. No invented thresholds or performance claims; establish budgets during research.

Definition of success: a serious acid producer finds the instrument interesting with AI disabled. No fake integrations or placeholder implementations presented as complete.
