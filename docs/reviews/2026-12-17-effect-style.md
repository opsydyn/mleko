# Effect style review · 17 December 2026

Reviewed `97742fb` on `main` against [ADR 0006](../adr/0006-audio-in-idiomatic-effect.md), including the 2 December amendment. Local audit with Effect 4.2.1, Oxlint 1.96.0 and Oxlint Effect 2.8.0. The release adds four opt-in functional rules. The CI policy is unchanged.

## Playback findings in priority order

1. **A failed extension can split the page and worklet state.** [Track.extend](../../packages/audio/src/local-track.ts#L261) replaces the source and both channels before copying and posting them. A temporary Vitest probe using the [test Layer](../../packages/audio/src/local-track.test.ts#L19) opened a one-second incomplete buffer, made the next `port.postMessage` throw once, then attempted a ten-second extension. The result was `TrackFailure`, one recorded Load and a reported duration of **10 seconds**. The [player fallback](../../apps/playground/src/first-light.ts#L2625) covers fetching and decoding, while extension happens later. Stage the candidate channels, post them, then commit the page state. On failure, complete the original opening or surface a terminal failure. Keep a regression test for duration, seek bounds and EOF. This reproduces an injected synchronous failure only.
2. **A stale failure can overwrite the status display.** [loadAudio](../../apps/playground/src/first-light.ts#L3064) checks the turn inside `mark`, then writes the failure text unconditionally. The previous [background load](../../apps/playground/src/first-light.ts#L3021) can still run while the replacement decodes. Guard both writes together. Test A failing after B starts on the same deck, including B failing before installation. Preserve the currently playable track until replacement succeeds. This is a code-path finding, unverified in a browser.
3. **Track lifetime is scoped, but the player still coordinates cancellation by hand.** [makeTrack](../../packages/audio/src/local-track.ts#L88) acquires nodes and a replaying PubSub, releases both, and exposes reports as a Stream. TrackAudio has live and test Layers. Track itself is an inferred handle with mutable transport state. The [player](../../apps/playground/src/first-light.ts#L1855) subscribes to frames and Ended, uses ScopedRef and per-deck fibers, and still owns preset revisions, a closed flag and [line input fibers](../../apps/playground/src/first-light.ts#L3286). Move one lifecycle at a time into scoped commands or subscriptions. Keep the seek jump and track generation where they identify reports. Verify reverse completion, unplug during permission prompts and close during load.
4. **Quantities remain interchangeable.** [Move and Seek](../../packages/audio/src/platter.ts#L257) duplicate the seconds-to-samples conversion. [Reports](../../packages/audio/src/platter-processor.ts#L92) divide back. Level, gain, filter frequency and jump are numbers. Start with typed Seconds, Samples, Rate and Jump and a single conversion pair, then Level, Gain and Hertz. Check invalid ranges at entry. [Protocol schemas](../../packages/audio/src/platter-protocol.ts) constrain several fields, but MessageEvent annotations alone perform no runtime validation. Keep validation and optics off the audio thread. [estimateBpm](../../packages/audio/src/tempo.ts#L95) still returns number or undefined. Adapt absence to Option at the public boundary and preserve the worker's cloneable representation.

## What to preserve

- [step](../../packages/audio/src/platter.ts#L235) returns records, and render mutates the current platter. The amendment allows plain updates. The [schema property](../../packages/audio/src/platter.test.ts#L314) freezes the input for five commands. Add Tempo, Nudge and Transport and check exactly which fields may change. Example tests already exercise those commands.
- Keep typed-array loops in render, beat phase, analysis, frame reads and tempo estimation imperative. The processor also smooths transitions and posts reports every second block. The [bundle test](../../packages/audio/src/platter-worklet.test.ts#L27) passed with a single chunk, no node_modules dependencies and a **6,144-byte exclusive limit**. The ADR still records 4 KiB. Reconcile that budget explicitly before adding runtime imports. No new mutation score, device latency or browser playback evidence was collected.

## Rule decisions

| Run | Files | Effect diagnostics |
| --- | ---: | ---: |
| Current gate | 504 | 0 |
| Recommended + strict UI with all 23 exceptions restored, retaining path overrides | 504 | 4,094 |
| All 174 Effect 4 rules on normal paths, no overrides | 504 | 14,222 |
| All 174 across apps, packages, infra, tools, verification and both configs | 599 | 16,966 |

The wider run reports 44 rules across 516 files. Audio accounts for 2,051 hits, 1,268 outside test files. The playground has 4,363, Mleko 2,313 and Effect Knobs 1,975. Counts overlap at the same expressions. Two additional built-in diagnostics concern a control regex in tools and an unused variable in verification.

- **Keep the 98 default-on rules** with the current host exceptions. Node imports and environment reads in scripts explain 76 hits on normal paths. Review model overlay casts, dynamic imports and Effect ladders in tools and verification separately before expanding CI.
- **Keep the five path rules** for Knobs, showcase and promo sources. Extend them first to extracted pure player reducers. A zero switch count in audio misses the actual platter switch. The new control-flow rule also checks import-free files. Avoid applying it to the entire worklet dependency graph.
- **Revisit the 18 disabled rules in small groups.** Prioritize hidden execution and run boundaries together because they flag overlapping calls. Audit inline provision at service construction separately from tests. Review ad hoc errors before style. The smallest cleanups are the showcase demoWave IIFE, jog callback null contract and two nested host test calls. Leave extraction, sentinel, magic string, expression shape, wrappers, arrow returns and state spreads advisory until the relevant model is isolated.
- **Strict DDD adds 31 rules** beyond the presets. Four fire. Inspect cause loss in [stream reads](../../apps/playground/src/first-light.ts#L2915), [analysis](../../apps/playground/src/track-analysis.ts#L9) and [server discovery](../../apps/playground/src/source-mleko.ts#L376) before enabling. Keep public errors redacted. Review the empty NotMleko tag and sixteen schema IDs by domain. Make ignored MIDI variants and the Machined display case explicit where exhaustive handling is intended. Zero hits on unit modeling cannot prove dimensional safety.
- **Pilot the four new rules on pure models.** They produce 10,500 wider hits. Start with deep readonly for immutable contracts, then reassignment and control flow in reducers. Inspect collection matches manually because method names are heuristic. Exclude mutable platform resources and sample buffers from that pilot.
- **Other opt-ins** include ten clean candidates for test, resource and concurrency checks. Trial those in CI first. Check ownership of the [audio worker fiber](../../apps/playground/src/audio-workers.ts#L117) before enabling no-unscoped-background-fiber. Review the [unplug signal](../../packages/audio/src/line-in.ts#L160) as a browser event bridge before banning Deferred. Keep positional booleans, flow preference, generator style and explicit channel annotations advisory. Prefer named domain modes for ambiguous calls such as loading a complete track.

## Reproduction and inventory

Run `bun run lint:effect:audit -f json > /tmp/mleko-effect.json`. Exit 1 is expected with findings. For normal paths use the same arguments as `bun run lint` with `-c oxlint.audit.ts` replacing the config flag. The [audit config](../../oxlint.audit.ts) keeps the generated client and build exclusions. This is a syntax audit of files Oxlint discovers. It excludes native code and uses no optional type-aware backend.

The tables partition the plugin's Effect 4 allRules map by current policy. Strict DDD overlaps 15 preset rules, counted under their existing policy. Five other registered rules belong to Effect 3 and are excluded (`require-service-accessors`, `require-service-dependencies`, `no-runtime-runfork`, `no-effect-async`, `no-effect-orElse-ladder`). Audio is a subset of both columns. Zero means no report under the rule's own scope.

## Enabled (96)

| Rule | Normal paths | Wider audit | Audio |
| --- | ---: | ---: | ---: |
| `no-acquire-without-scoped-release` | 0 | 0 | 0 |
| `no-arrow-ladder` | 0 | 0 | 0 |
| `no-async-effect-combinator-callback` | 0 | 0 | 0 |
| `no-atom-registry-effect-sync` | 0 | 0 | 0 |
| `no-blocking-call-in-effect` | 0 | 0 | 0 |
| `no-boolean-domain-flag` | 0 | 0 | 0 |
| `no-boundary-try-catch-without-effect-map` | 0 | 0 | 0 |
| `no-branch-in-object` | 0 | 0 | 0 |
| `no-catchall-generic-rethrow` | 0 | 0 | 0 |
| `no-console-in-effect-flow` | 0 | 0 | 0 |
| `no-date-now-in-effect` | 0 | 0 | 0 |
| `no-domain-meaning-by-folder-only` | 0 | 0 | 0 |
| `no-effect-all-step-sequencing` | 0 | 0 | 0 |
| `no-effect-as` | 0 | 0 | 0 |
| `no-effect-bind` | 0 | 0 | 0 |
| `no-effect-do` | 0 | 0 | 0 |
| `no-effect-fail-error-message` | 0 | 0 | 0 |
| `no-effect-ignore` | 0 | 0 | 0 |
| `no-effect-in-flow` | 0 | 0 | 0 |
| `no-effect-ladder` | 0 | 3 | 0 |
| `no-effect-log-without-structured-context` | 0 | 0 | 0 |
| `no-effect-side-effect-wrapper` | 0 | 0 | 0 |
| `no-effect-succeed-variable` | 0 | 0 | 0 |
| `no-effect-sync-console` | 0 | 0 | 0 |
| `no-effect-ui-eager-boundary-io` | 0 | 0 | 0 |
| `no-effect-ui-io-in-pure-callbacks` | 0 | 0 | 0 |
| `no-effect-ui-runtime-escape` | 0 | 0 | 0 |
| `no-exception-domain-error` | 0 | 0 | 0 |
| `no-family-collection-read` | 0 | 0 | 0 |
| `no-fire-and-forget-fork` | 0 | 0 | 0 |
| `no-flatmap-ladder` | 0 | 0 | 0 |
| `no-fork-in-loop` | 0 | 0 | 0 |
| `no-fromnullable-nullish-coalesce` | 0 | 0 | 0 |
| `no-gen-for-mapping` | 0 | 0 | 0 |
| `no-global-mutable-concurrency-state` | 0 | 0 | 0 |
| `no-implicit-state-machine-object` | 0 | 0 | 0 |
| `no-json-parse-without-schema` | 0 | 0 | 0 |
| `no-large-anonymous-flow` | 0 | 0 | 0 |
| `no-layer-merge-in-request-handler` | 0 | 0 | 0 |
| `no-layer-provide-in-service-definition` | 0 | 0 | 0 |
| `no-log-only-error-handling` | 0 | 0 | 0 |
| `no-manual-resource-close` | 0 | 0 | 0 |
| `no-manual-service-object-export` | 0 | 0 | 0 |
| `no-match-effect-branch` | 0 | 0 | 0 |
| `no-match-void-branch` | 0 | 0 | 0 |
| `no-mixed-pillar-function` | 0 | 0 | 0 |
| `no-model-overlay-cast` | 0 | 1 | 0 |
| `no-namespace-effect-import` | 0 | 0 | 0 |
| `no-nested-effect-gen` | 0 | 0 | 0 |
| `no-new-date-in-domain-logic` | 0 | 0 | 0 |
| `no-node-fs-in-effect-code` | 0 | 0 | 0 |
| `no-option-as` | 0 | 0 | 0 |
| `no-option-boolean-normalization` | 0 | 0 | 0 |
| `no-or-die-outside-boundary` | 0 | 0 | 0 |
| `no-overloaded-options-object` | 0 | 0 | 0 |
| `no-pipe-ladder` | 0 | 0 | 0 |
| `no-piped-yield-in-gen` | 0 | 0 | 0 |
| `no-promise-api-in-effect-logic` | 0 | 0 | 0 |
| `no-promise-concurrency-in-effect` | 0 | 0 | 0 |
| `no-public-generic-effect-error` | 0 | 0 | 0 |
| `no-race-without-cleanup` | 0 | 0 | 0 |
| `no-raw-domain-id-alias` | 0 | 0 | 0 |
| `no-raw-domain-primitive-params` | 0 | 0 | 0 |
| `no-raw-time-domain-field` | 0 | 0 | 0 |
| `no-react-state` | 0 | 0 | 0 |
| `no-render-side-effects` | 0 | 0 | 0 |
| `no-resource-without-acquire-release` | 0 | 0 | 0 |
| `no-return-in-callback` | 0 | 0 | 0 |
| `no-run-with-open-resource` | 0 | 0 | 0 |
| `no-service-layer-scatter` | 0 | 0 | 0 |
| `no-service-method-returning-promise` | 0 | 0 | 0 |
| `no-shared-mutable-state-across-fibers` | 0 | 0 | 0 |
| `no-string-sentinel-return` | 0 | 0 | 0 |
| `no-swallowed-catch-all` | 0 | 0 | 0 |
| `no-throw-in-effect-logic` | 0 | 0 | 0 |
| `no-timeout-with-noninterruptible-promise` | 0 | 0 | 0 |
| `no-try-catch-in-effect-logic` | 0 | 0 | 0 |
| `no-unbound-scope` | 0 | 0 | 0 |
| `no-unbounded-concurrent-retry` | 0 | 0 | 0 |
| `no-unbounded-effect-all` | 0 | 0 | 0 |
| `no-unbounded-queue-or-pubsub` | 0 | 0 | 0 |
| `no-uninterruptible-concurrent-region` | 0 | 0 | 0 |
| `no-unknown-boolean-coercion-helper` | 0 | 0 | 0 |
| `no-unobserved-fiber` | 0 | 0 | 0 |
| `no-workflow-in-behavior-pipe` | 0 | 0 | 0 |
| `no-wrapgraphql-catchall` | 0 | 0 | 0 |
| `no-yield-without-star-in-effect-gen` | 0 | 0 | 0 |
| `prefer-decorated-effect-before-gen` | 0 | 0 | 0 |
| `prefer-effect-service` | 0 | 0 | 0 |
| `prefer-gen-for-workflow` | 0 | 0 | 0 |
| `prefer-layer-mergeall-for-infrastructure` | 0 | 0 | 0 |
| `prefer-layer-pipe` | 0 | 0 | 0 |
| `prefer-named-flow` | 0 | 0 | 0 |
| `prefer-pipe-for-behavior` | 0 | 0 | 0 |
| `prevent-dynamic-imports` | 0 | 9 | 0 |
| `require-span-on-public-service-method` | 0 | 0 | 0 |

## Disabled (18)

| Rule | Normal paths | Wider audit | Audio |
| --- | ---: | ---: | ---: |
| `no-adhoc-domain-error` | 26 | 28 | 1 |
| `no-clever-effect-expression` | 189 | 189 | 5 |
| `no-domain-logic-in-conditional` | 47 | 47 | 5 |
| `no-effect-never` | 9 | 9 | 0 |
| `no-effect-wrapper-alias` | 122 | 124 | 7 |
| `no-hidden-effect-execution` | 13 | 18 | 0 |
| `no-iife-wrapper` | 1 | 2 | 0 |
| `no-inline-layer-provide-in-program` | 30 | 30 | 0 |
| `no-inline-runtime-provide` | 85 | 85 | 3 |
| `no-magic-domain-string` | 442 | 453 | 17 |
| `no-naked-object-state-update` | 93 | 212 | 1 |
| `no-nested-effect-call` | 2 | 6 | 0 |
| `no-return-in-arrow` | 560 | 704 | 23 |
| `no-return-null` | 1 | 1 | 0 |
| `no-run-effect-outside-boundary` | 13 | 18 | 0 |
| `no-string-sentinel-const` | 206 | 215 | 3 |
| `prefer-extracted-concept` | 906 | 916 | 91 |
| `warn-effect-sync-wrapper` | 54 | 54 | 5 |

## Strict DDD only (31)

| Rule | Normal paths | Wider audit | Audio |
| --- | ---: | ---: | ---: |
| `no-aggregate-state-overlay` | 0 | 0 | 0 |
| `no-command-boolean-mode` | 0 | 0 | 0 |
| `no-cross-context-internal-import` | 0 | 0 | 0 |
| `no-direct-aggregate-mutation` | 0 | 0 | 0 |
| `no-domain-ambient-io` | 0 | 0 | 0 |
| `no-domain-brand-assertion` | 0 | 0 | 0 |
| `no-domain-defect-for-expected-failure` | 0 | 0 | 0 |
| `no-domain-nondeterminism` | 0 | 0 | 0 |
| `no-early-catchall-null` | 0 | 0 | 0 |
| `no-empty-error-tag` | 1 | 1 | 0 |
| `no-error-as-public-effect-error` | 0 | 0 | 0 |
| `no-error-cause-loss` | 3 | 3 | 0 |
| `no-expected-state-as-error` | 0 | 0 | 0 |
| `no-generic-error-union-member` | 0 | 0 | 0 |
| `no-infrastructure-in-domain` | 0 | 0 | 0 |
| `no-mixed-effect-error-shapes` | 0 | 0 | 0 |
| `no-optional-state-payload` | 0 | 0 | 0 |
| `no-primitive-domain-return` | 0 | 0 | 0 |
| `no-public-aggregate-setter` | 0 | 0 | 0 |
| `no-raw-schema-domain-id` | 16 | 16 | 0 |
| `no-runtime-in-domain` | 0 | 0 | 0 |
| `no-schema-import-as-validation` | 0 | 0 | 0 |
| `no-state-boolean-cluster` | 0 | 0 | 0 |
| `no-throwing-decoder-in-effect` | 0 | 0 | 0 |
| `no-transport-model-in-domain` | 0 | 0 | 0 |
| `no-unknown-public-error-channel` | 0 | 0 | 0 |
| `no-unstructured-domain-event` | 0 | 0 | 0 |
| `no-untyped-service-error-channel` | 0 | 0 | 0 |
| `no-unvalidated-domain-input` | 0 | 0 | 0 |
| `no-write-in-query` | 0 | 0 | 0 |
| `require-exhaustive-domain-match` | 2 | 2 | 0 |

## Other opt-in (18)

| Rule | Normal paths | Wider audit | Audio |
| --- | ---: | ---: | ---: |
| `no-business-logic-in-pipe` | 1 | 1 | 0 |
| `no-effect-fn-generator` | 32 | 32 | 0 |
| `no-effect-type-alias` | 3 | 3 | 0 |
| `no-global-resource-singleton` | 0 | 0 | 0 |
| `no-manual-deferred-coordination` | 3 | 3 | 1 |
| `no-manual-effect-channels` | 59 | 59 | 1 |
| `no-missing-layer-provision-at-run` | 0 | 0 | 0 |
| `no-nested-acquire-release` | 0 | 0 | 0 |
| `no-positional-boolean-literal` | 637 | 679 | 144 |
| `no-request-scoped-long-lived-resource` | 0 | 0 | 0 |
| `no-resource-succeed-escape` | 0 | 0 | 0 |
| `no-runpromise-in-non-async-test-body` | 0 | 0 | 0 |
| `no-test-mock-layer-when-default-available` | 0 | 0 | 0 |
| `no-unscoped-background-fiber` | 1 | 1 | 0 |
| `no-yield-with-held-mutable-ref` | 0 | 0 | 0 |
| `no-yield-with-held-semaphore-permit` | 0 | 0 | 0 |
| `prefer-flow-for-pure-pipeline` | 791 | 792 | 16 |
| `require-effect-flip-for-error-test` | 0 | 0 | 0 |

## Selected paths (5)

| Rule | Normal paths | Wider audit | Audio |
| --- | ---: | ---: | ---: |
| `no-call-tower` | 44 | 52 | 7 |
| `no-if-statement` | 579 | 599 | 74 |
| `no-switch-statement` | 7 | 7 | 0 |
| `no-ternary` | 641 | 647 | 47 |
| `no-try-catch` | 47 | 80 | 6 |

## Functional strict (4)

| Rule | Normal paths | Wider audit | Audio |
| --- | ---: | ---: | ---: |
| `no-imperative-control-flow` | 4081 | 5007 | 694 |
| `no-mutable-collections` | 852 | 1050 | 89 |
| `no-reassignment` | 2754 | 3530 | 706 |
| `require-deep-readonly` | 793 | 913 | 105 |

## Enabled except scripts (2)

| Rule | Normal paths | Wider audit | Audio |
| --- | ---: | ---: | ---: |
| `no-node-platform-in-shared-code` | 49 | 277 | 0 |
| `no-process-env-direct-read` | 27 | 88 | 0 |
