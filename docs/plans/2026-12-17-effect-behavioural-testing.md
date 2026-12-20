# Behavioural testing and idiomatic Effect

Proposed 17 December 2026 · [ADR 0006 and its amendment](../adr/0006-audio-in-idiomatic-effect.md) · [Style review and complete rule inventory](../reviews/2026-12-17-effect-style.md)

**Start with a track that plays one second while the remaining nine arrive.** If sending the whole track fails, the player should still know what the worklet can play. If the listener chooses another track during that transfer, the old request must lose control of the status display.

Use those two cases to judge the tests, the design of the player and the value of new tooling. Keep Effect as the application architecture. Tear and XState are candidates for test dependencies. All phases below are proposed. The plan changes no runtime behaviour or CI policy.

## P0 — Establish the baseline

Record the checkout, versions, worker count, test durations, skips, mutation survivors and worklet bytes. Repeat the default suite and a four-worker run on the same machine. The review saw a five-second timeout in [the demo file test](../../apps/playground/src/dj-demo.test.ts#L97) and a passing four-worker run. Separate cheap naming assertions from expensive waveform and WAV checks. Measure synthesis before changing any timeout.

Repeat the four lint runs below and retain per-rule, per-path results. Record the existing browser cases for [reverse completion](../../apps/playground/browser/files.spec.ts#L124), the native reference checks and the actual worklet module list. Reconcile the ADR's 4 KiB budget with the [current test's strict limit of 6,144 bytes](../../packages/audio/src/platter-worklet.test.ts#L27). Keep the existing guard in force while deciding.

**Exit when** a second run can reproduce the baseline and explain differences. Keep skipped, unmeasured and passing checks distinct.

## P1 — Extend the Effect UI tests

Build on [Knobs stories](../../packages/effect-knobs/src/logic.story.test.ts) and [running controls](../../packages/effect-knobs/src/controls.play.test.ts). Use the installed Effect 4.2.1 APIs. Start with a knob, a momentary button and a jog gesture.

| Question | Test |
| --- | --- |
| Does each message preserve the model and emit the right requests? | Use Story.make for examples and Story.check for generated messages and command settlements. Shrink a failure and replay it. |
| Can an interaction leave a button held? | Use Story.explore with a finite set of press, release, cancel and prop changes. Record depth, reachable records and whether the search closed. |
| Can a user trigger the action through the view? | Use HtmlScene for pointer and keyboard handlers, disabled controls and ignored input. |
| Do real children, commands and subscriptions cooperate? | Use HtmlPlay with controlled Layers, animation frames, files, media queries and global events. Check cleanup on unmount. |
| Does the same scenario work in a browser? | Share one Case between HtmlPlay.fromCase and BrowserCase.mount. Keep Playwright for real focus, pointer capture and browser defaults. |

Try Story.fromLog on a recorded update sequence. Keep a minimal regression example independent of the log format.

**Exit when** removing clamping or dropping a release is detected at the appropriate layer, the failure replays, and restoring the behaviour passes. Record which interactions require a browser.

## P2 — Specify track ownership and reproduce failures

Write a small independent model using Effect, Vitest and fast-check. Keep the installed track, pending request, playback state and scope lifetime separate for each deck. A replacement can be loading while the old track plays. Observe public duration, accepted loads, seek bounds, reports, visible status and releases. Avoid importing production transition logic into the expected results.

Drive [makeTrack](../../packages/audio/src/local-track.ts) through the [existing test Layer](../../packages/audio/src/local-track.test.ts). Control file reads, decode completion, message delivery and output time independently. Use explicit completion signals and a virtual clock for Effect timers. A posted message and audible output happen at different times.

| Sequence | Required observation |
| --- | --- |
| Open one second, fail the ten-second transfer synchronously | Duration and seeks stay within the opening. Complete the opening or signal terminal failure so EOF cannot wait forever. |
| Start request 2 while request 1 is extending, then fail 1 | Request 2 owns status. Repeat with 2 failing before installation and with 2 succeeding. |
| Seek twice, deliver old Position and Ended reports | Old reports cannot finish or move the current transport. Preserve the audible timeline for queued samples. |
| Replace deck A during deck B playback | B keeps its track, position ownership and resources. |
| Close during decode, permission or analysis, then deliver a late result | Each acquired resource releases once. No new UI update or playback starts. |

For [streaming tracks](../adr/0032-listening-like-a-streaming-service.md), model Open and Append separately. The declared duration may exceed the audio received. Test waiting after a seek, resumption on arrival and early EOF.

The first row failed in a temporary test with an injected exception. The second is a code review finding. Establish whether it occurs through the real player before calling it a reproduced race.

**Exit when** the transfer failure has a permanent regression test and each ordering has a recorded outcome. Land a confirmed fix with its failing-then-passing test as soon as ready. P3–P5 need not delay fixes. Retain a reversible fault for later comparisons.

## P3 — Evaluate Tear

Run the P2 scenarios with [Tear](https://github.com/anomalyco/tear) in a separate Bun model test. Use real scoped Effect code and control only external boundaries. Determine experimentally which promise completions, fiber schedules and clocks Tear controls. Repeat the same seed and replay token in a fresh process. Compare the shortest failing trace, setup cost and runtime with P2.

**Adopt only if** Tear reliably exposes an additional meaningful ordering or materially simplifies reproducing one. If scheduling remains outside its control, document that limit and retain explicit completion signals.

## P4 — Evaluate XState v6

Use [XState v6 model-based testing](https://stately.ai/docs/xstate/v6/model-based-testing) as a test-only specification over the same observations. Bound the graph to two request identities, representative durations and a finite set of seek positions. Exercise edges, ignored events, retries and return paths with testPaths. Use propertyTest for generated values and longer sequences. Compare coverage with P2, including transitions missed by shortest paths.

**Adopt only if** the beta tooling exposes a missing behaviour or makes coverage substantially easier to maintain. Reject a model that merely duplicates the player reducer.

## P5 — Choose the testing tools

Compare P2–P4 on identical faults and a fixed time budget. Include a missing finalizer, stale status write and premature duration change. Record detection, replay success in a clean process, trace length, elapsed time and maintenance cost. Run the corrected implementation as a control.

**Exit when** a written decision identifies which tool owns each test class. Keep Effect UI and the existing property tests as the default. Remove unsuccessful experiments and avoid parallel specifications for the same behaviour.

## P6 — Complete ADR 0006 in small changes

1. Stage candidate audio channels, send the load and commit page state only after successful posting. Cover failure of the fallback itself. Keep the status write and request ownership check together.
2. Preserve the scoped graph, Stream of reports and live/test TrackAudio Layers. Move preset loading, line input and transport coordination into scoped commands and subscriptions one lifecycle at a time. Keep seek jumps and track generations where they identify reports. Test interruption before removing counters.
3. Extend the [platter property](../../packages/audio/src/platter.test.ts#L314) to Tempo, Nudge and Transport alongside the five existing commands. Generate sequences interleaved with render blocks. Check unchanged fields, finite output, fractional seeks and EOF. Repeat mutation testing on the same source set.
4. Introduce Samples, Seconds, Rate and Jump with a named conversion pair, then Level, Gain and Hertz. Test unit mix-ups at compile time and range failures at entry. Use optics for immutable page state where they clarify updates. Keep plain worklet updates under the amendment. Expose tempo absence as Option while preserving cloneable worker messages.

**Exit after each change** with the relevant regressions, unchanged browser acceptance cases, numerical references and bundle checks passing. Keep Effect runtime imports, allocating optics and per-sample validation out of the worklet. Retain imperative rendering, beat, analysis, frame-read and tempo loops. Measure playback under load separately from synthetic tests.

## P7 — Expand coverage and tighten lint

Extend the strongest tests to dual-deck cueing and crossfades, Rack patch validity and save/restore, MIDI learning, interrupted music streams, permission cancellation and GPU loss. For each area, identify the observable invariant and demonstrate a fault the test catches before adding it to CI.

### Lint rollout across P0–P8

The [full rule review](../reviews/2026-12-17-effect-style.md#reproduction-and-inventory) owns the individual counts. The baseline at `97742fb` with the local plugin upgrade was zero diagnostics on 504 gated files, 4,094 with the 23 exceptions restored and overrides retained, 14,222 with all rules on those paths, and 16,966 Effect diagnostics on 599 files in the wider audit. These counts overlap. The wider audit uses `bun run lint:effect:audit -f json` and exits nonzero on findings.

| Policy group | Rules | Proposed treatment |
| --- | ---: | --- |
| [Enabled](../reviews/2026-12-17-effect-style.md#enabled-96) | 96 | Preserve throughout. Inspect model overlay casts, dynamic imports and Effect ladders before widening paths. |
| [Enabled except scripts](../reviews/2026-12-17-effect-style.md#enabled-except-scripts-2) | 2 | Preserve host-specific Node and environment exceptions. |
| [Selected paths](../reviews/2026-12-17-effect-style.md#selected-paths-5) | 5 | Keep Knobs, showcase and promo checks. Extend to pure player reducers extracted in P6. |
| [Disabled](../reviews/2026-12-17-effect-style.md#disabled-18) | 18 | Review hidden execution and runtime boundaries together in P2–P6. Separate service provision from test setup. Address error handling before expression style. |
| [Strict DDD additions](../reviews/2026-12-17-effect-style.md#strict-ddd-only-31) | 31 | Review lost causes, empty error tags, raw schema IDs and match fallbacks in P6–P7. Preserve public error redaction. |
| [Functional strict](../reviews/2026-12-17-effect-style.md#functional-strict-4) | 4 | Pilot deep readonly on contracts, then reassignment and control flow on pure reducers. Inspect collection heuristics manually. Keep sample buffers and platform resources outside the pilot. |
| [Other opt-ins](../reviews/2026-12-17-effect-style.md#other-opt-in-18) | 18 | Trial the ten clean test, resource and concurrency checks in P7. Inspect the audio worker fiber and review Deferred event bridges individually. Keep remaining style rules advisory. |

**Promotion criterion for each of the 174 rules** — record its intended paths, a violation it detects, a legitimate case it allows and the remaining findings. Promote a rule only on clean, reviewed paths. Record a reason and revisit condition for exceptions. Keep all-rules output diagnostic. A clean syntax check cannot establish unit safety, correct cancellation or audio fidelity.

## P8 — Make failures repeatable in CI

| Cadence | Proposed checks |
| --- | --- |
| Local edits | Focused examples, properties, stories and scenes |
| Pull requests | Existing gates plus bounded exploration, running component tests, saved regressions and selected simulations |
| Merge | Broader sequences and browser integration, retaining existing PR coverage |
| Scheduled | Longer generated runs, mutation testing and replay verification |
| Release | Native parity, worklet size, browser playback and device performance |

Keep the smallest failing sequence, seed or replay token, tool versions and expected observation. Turn confirmed failures into named regressions. Report explored edges, depth limits, mutation survivors, flaky runs and elapsed time separately. Set budgets from P0 measurements.

**Exit when** a clean checkout can replay a failure, the corrected code passes the same sequence, and CI costs and uncovered behaviours are visible. Keep device-only checks explicitly outstanding until measured.
