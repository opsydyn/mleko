# Architecture review, 12 December 2026

A read-only review of Mleko as it stands on the `opensubsonic` branch at `0860793`, set against the [engineering handoff](#sources) of 7 December and compared with `main` at `882a419`. Nothing in the code was changed. File references are to this branch unless they say `main`.

## Verdict

The parts that were designed deliberately are sound: the packages depend on each other in one direction, the protocol client is generated with provenance and a drift gate, the deck's playback model is pure with a thin worklet around it, and almost every claim about the picture has measured evidence behind it.

The product the handoff describes is mostly not built yet. Stage 1 is nearly done and stage 3 is half done. There is no server, no cache and no source abstraction, and audio still runs on the browser's own decoder with copied samples.

Three things matter more than any missing piece:

1. **The library hands a deck a whole `File`.** That one type fixes the cold start at the full download and leaves no place for a second source. It is the cheapest structural fix and it unblocks the most.
2. **The Player's entry file is where every capability lands.** `first-light.ts` is 1,858 lines here and both branches edit it. It is the only file that conflicts in a trial merge today.
3. **The two branches are five days and 179 commits apart.** `main` has 170 commits of picture and control-surface work; this branch has 9 commits of platform work. The handoff's critical path, stages 2 to 4, is on the slower one.

## Where each stage stands

| Stage | Exit gate in the handoff | State | What is missing |
| --- | --- | --- | --- |
| 0 Baseline | App builds and tests; baseline recorded | Done | — |
| 1 Protocol package | Generated client passes Navidrome tests; binary stream and errors verified | Nearly done | API-key login and extension discovery in the app; `getAlbumList2`, playlists, `scrobble`; a published endpoint matrix; the Navidrome tests in the gate; the package is still private |
| 2 Cloudflare slice | Import a track to R2, domain commit, D1 projection, authenticated browse and ranged stream | Not started | All of it. The deployed stack is static assets with no server code |
| 3 Audio baseline | Play, seek, cancel, cache and measure local and remote; compare native with custom | Half done | A cache; a start that does not wait for the whole download; the native comparison |
| 4 Real-time engine | Two decks, bounded buffers, sample scheduling, equal-power crossfade, underrun tests | Two decks and the crossfade work, by a different design | Bounded buffers, commands timed to a sample, an underrun counter, headroom or a limiter |
| 5 Visual integration | MilkDrop from the master mix; dual visual transition; stress test | Largely done before the handoff | A stress test with audio under load |
| 6 Release readiness | Second client, security checks, backup and restore, deploy docs, benchmarks | Not started | All but the static deploy gate and its documents |

Stage 3's numbers, from the [benchmark](../../apps/playground/bench/README.md), on one machine with Navidrome on localhost:

| Case | Baseline p50 / p95 (ms) | Progressive p50 / p95 (ms) |
| --- | --- | --- |
| Local FLAC | 457 / 734 | 37 / 267 |
| Local MP3 | 467 / 486 | 51 / 76 |
| Navidrome FLAC | 677 / 741 | 256 / 274 |
| Navidrome MP3 | 544 / 575 | 136 / 163 |

Play to sound is about 23 ms. The remote figures have no real network in them: the FLAC's 230 ms is a 32.7 MB download over loopback.

## The system as built

```mermaid
flowchart TD
  PICK[Picked file] --> FILE[Whole File in memory]
  NAV[Navidrome] -->|getSong, stream, getCoverArt| LIB[library.ts]
  LIB --> FILE
  FILE --> DEC[decodeAudioData: the opening, then the whole]
  DEC --> BUF[AudioBuffer on the page]
  BUF -->|a copy, transferred| PLAT[Platter worklet, one per deck]
  PLAT --> MIX[Web Audio nodes: trim, EQ, filter, echo, crossfade]
  MIX --> OUT[Destination]
  MIX --> TAP[Analyser taps]
  TAP --> VIS[MilkDrop scenes on WebGPU]
  BUF -->|a mono copy| AN[Analysis worker: tempo, beats, waveform]
```

Against the handoff's diagram, three boxes are absent: the `MusicSource` port, the encoded-byte cache and the decoder worker. The ring buffers and the single mixing worklet are replaced by one worklet per deck feeding a graph of browser nodes.

| Project | Role | Depends on | Size | Tests |
| --- | --- | --- | --- | --- |
| `@widmo/webgpu` | Render graph, device, session | — | 1,170 lines | 1 file |
| `@widmo/ui-webgpu` | Effect UI host for GPU scenes | webgpu | 268 | 1 |
| `@widmo/visuals` (`packages/widmo`) | Preset import, equations, shaders | audio, ui-webgpu, webgpu | 5,532 | 3 |
| `@widmo/audio` | Platter, mixer, taps, analysis, tags | — | 5,548 | 14 |
| `@opsydyn/opensubsonic-effect` | Generated client, auth, streams | — | 938 authored, about 1 MB generated | 3, plus Navidrome |
| `@opsydyn/effect-knobs` | Controls | Pleat | 15,962 | 34 |
| `apps/playground` | The Mleko app | all six | 11,675 | 14, and 24 browser specs |

No package imports an app, and no cycle exists. `bun run check` passed on this commit, on its second run (see M3): 809 unit tests passed and 16 were skipped, all of them the Navidrome suite; 188 browser tests passed and 4 were skipped, all of them the latency benchmark.

## What is working

- **Dependency direction holds.** The import tally matches the manifests. The protocol and audio packages import neither Cloudflare nor UI, as the handoff asks.
- **The protocol package is reproducible.** The specification is vendored with its source, date and SHA-256, patched by two small named files, and regenerated in the gate ([PROVENANCE.md](../../packages/opensubsonic-effect/vendor/PROVENANCE.md)). Envelope failures and transport failures are separate types.
- **The platter is a pure model.** `step` is a function, the worklet shell is 93 lines, and commands and reports are Schema unions ([platter-protocol.ts](../../packages/audio/src/platter-protocol.ts)).
- **Newer code shows the pattern to converge on.** Track loading uses `ScopedRef`, `FiberHandle` and `switch`-mode Commands, so a superseded load is interrupted and not merely ignored.
- **Latency is measured.** Milestones are marked on the page's own timeline and read back by a spec.
- **Production deploys through a gate.** A clean `main` whose check passes, with the stage parsing tested ([deploy.ts](../../infra/deploy.ts)).
- **Verification is deep.** 1,574 of 1,986 tracked files are evidence under `verification/`.

## Findings

### High

**H1. There is no source port; a deck receives a whole `File`.**
The seam is `type Load = (file: File, tags?) => Effect<void>` at [library.ts:158](../../apps/playground/src/library.ts). To satisfy it, [song-file.ts:39–42](../../packages/opensubsonic-effect/src/song-file.ts) collects the entire stream and builds a `File`. The client already returns a byte `Stream` with ranges, ETag and length, and the Navidrome suite proves spans and suffixes work, but the app cannot use them through this seam. On a 100 Mbit/s link the benchmark FLAC would spend about 2.6 s downloading before its 10 ms opening decode starts. A second source, such as the stage 2 server, would have to be wired into the Player again.
*Do:* define `MusicSource` in its own module with search, song details, cover and a track descriptor carrying a byte stream, length, type and what the server can do. Make OpenSubsonic and a picked file its two adapters. Decode the opening as soon as its bytes have arrived.

**H2. The Player's entry file has become the system.**
[first-light.ts](../../apps/playground/src/first-light.ts) holds the Transport component, the library panel and `showFirstLight`, one closure with 23 `let` statements declaring over thirty variables. Six hand-kept counters reject stale work (`presetRevision`, `bPresetRevision`, `repairRevision`, `lineRevision`, `loadTurns`, `generation`). It writes `status.textContent` in some thirty places. [dj-session.ts:47–70](../../apps/playground/src/dj-session.ts) reaches into it through a 19-member callback object and polls on a 100 ms interval. The file was 689 lines when [ADR 0006](../adr/0006-audio-in-idiomatic-effect.md) was written; its step 2 is unfinished. On `main` the Rack repeats the shape: `rack-view.ts` is 1,857 lines.
Only browser tests can reach this code, and every capability added so far has landed in it.
*Do:* finish ADR 0006 step 2 by lifting the deck loader (`loadSteps`, `finishLoad`, `settle`) into a module with its own tests, behind the port from H1. Move presets and line-in onto the same `FiberHandle` pattern, which retires four of the six counters.

**H3. The branches are diverging in the one file both need.**
Both started from `e6c81d8` on 7 December. A trial merge in memory reports one conflicting file, `first-light.ts`, changed by 509 lines here and 251 on `main`. `main` also changed `dj-session.ts`, `packages/audio/src/index.ts` and the gate itself, which now runs `showcase:browser`. ADRs 0012 and 0013 exist only on `main`.
*Do:* bring `main` into this branch before more Player work lands here. That leaves `main` untouched and keeps the eventual merge small. It has not been done.

**H4. The real-time path is undecided and unrecorded.**
The handoff's section 6 describes a decoder worker, an OPFS cache, shared ring buffers and one mixing worklet. What exists met stage 3's numbers with none of them, which the handoff allows: it says to measure first. But stage 4's gate cannot be met by extending the present design:

| Handoff asks | As built | Evidence |
| --- | --- | --- |
| Bounded PCM buffers | Whole track decoded, then copied to the worklet: about 92 MB per copy for four minutes, two copies per deck | [local-track.ts:97–99](../../packages/audio/src/local-track.ts), [ADR 0004](../adr/0004-platter-playback.md) |
| Starts and fades timed to a sample | Commands carry no time; they apply in whichever block the message lands | [platter-protocol.ts:8–22](../../packages/audio/src/platter-protocol.ts) |
| Underrun counter | None. An undecoded edge plays silence without counting it | [platter.ts](../../packages/audio/src/platter.ts) |
| No allocation in the render loop | A report object is built and posted every second block | [platter-processor.ts:80–88](../../packages/audio/src/platter-processor.ts) |
| Headroom or limiting | Master gain goes straight to the destination | [dj-mixer.ts:115–116](../../packages/audio/src/dj-mixer.ts) |
| Actual output sample rate | 48 kHz forced in three places; other rates rejected | [first-light.ts:1001](../../apps/playground/src/first-light.ts), [local-track.ts:64](../../packages/audio/src/local-track.ts) |
| Cross-origin isolation | Declined in the headers file and in ADR 0010 | [_headers](../../apps/playground/public/_headers) |

No source file mentions `SharedArrayBuffer`, OPFS or WebCodecs.
*Do:* write the ADR the handoff names ("real-time path, fallbacks") before building any of it. A sensible order is the streamed start from H1, then the encoded-byte cache, then an underrun counter and timed commands. Ring buffers and a single mixer should wait for a measured need. Turn on isolation early in a spike: it is two header lines today and harder once a server and third-party covers are involved.

### Medium

**M1. A typed address defaults to plain HTTP.**
[library.ts:76](../../apps/playground/src/library.ts) prefixes `http://` to a bare address. Every request then carries the username, salted MD5 token and salt in its query string ([client.ts:28–33](../../packages/opensubsonic-effect/src/client.ts)), which anyone on the path can replay. The handoff allows token login "over HTTPS". The deployed app is served over HTTPS, where a browser should block such a request as mixed content unless the server is on loopback. That last point follows from browser rules and was not tested here.
*Do:* default to `https://`, allow `http://` only for loopback and private addresses with a visible warning, and test the hosted case.

**M2. The app never asks what the server can do.**
`getOpenSubsonicExtensions` is tested against Navidrome, and an `ApiKey` credential exists with unit tests of its shape, but the app always logs in with a salted token ([library.ts:191](../../apps/playground/src/library.ts)). The handoff prefers API keys where advertised. Capability discovery belongs in the port from H1.

**M3. Integration evidence sits outside the gate.**
The 16 Navidrome tests skip unless an environment variable names a server, and the latency spec skips unless `MLEKO_BENCH=1`. A regression in ranged streaming or in start-up time would pass `bun run check`. CI is paused and there is no remote. The browser suite also uses a fixed port, 48761, so two checkouts cannot run the gate at once: the first run for this review failed that way and passed on a second.
*Do:* add an opt-in Moon task that starts the pinned Navidrome and runs both, and take the preview port from the environment.

**M4. Stage 1 and 3 decisions have no record.**
There is no ADR for using the generated client with the unused `httpapi` contract kept alongside, for the library in the Player, or for progressive playback's premise that a prefix decodes to the same samples. The handoff asks for short ADRs on exactly these.

**M5. The audio package holds more than audio.**
[id3.ts](../../packages/audio/src/id3.ts), `track-tags.ts`, `genres.ts` and `colour.ts` are metadata and presentation. `library.ts` imports `@widmo/audio` only for tag types. They would have to leave before the engine can stand alone as the handoff's headless package.

**M6. ADR 0007 is one step into six.**
The uniforms are still filled by index, with the test perturbations in production code ([index.ts:89–180](../../packages/widmo/src/index.ts)); the validator still gives one message for every rule ([graph.ts:72](../../packages/webgpu/src/graph.ts)); `importMilk` still chooses a format by catching.

### Low

- **L1. Stale comment and old names.** [library.ts:17](../../apps/playground/src/library.ts) says the address and username last only while the page is open; they are kept under `widmo/library/*` keys, which are new names that should say `mleko`.
- **L2. Imports that escape their project.** The app imports the worklet by path into `packages/audio/src`, and two verification fixtures ([first-light.ts:56–58](../../apps/playground/src/first-light.ts)). Every package's own test config imports `apps/playground/pleat.ts`.
- **L3. Signal code in the UI library.** The analysis worker imports `envelope` from effect-knobs ([track-analysis-worker.ts](../../apps/playground/src/track-analysis-worker.ts)).
- **L4. Lint backlog.** 25 rules are off with 439 open findings between them ([oxlint.config.ts](../../oxlint.config.ts)); the Player files are where most would be.
- **L5. Names that mislead.** `packages/widmo` is `@widmo/visuals`; the main programmable path is called `legacy`.
- **L6. Record keeping.** ADR 0011 is still "Proposed". ADR 0003 has grown into a running log, 44 KB here and 108 KB on `main`.
- **L7. One 882 KB script.** The app ships as a single chunk; the DJ desk and library could load on demand.

## Recommended order

1. Bring `main` into this branch (H3).
2. Record the decisions already taken: generated client, progressive playback (M4).
3. Define `MusicSource` and start a track from a stream (H1, M2), lifting the deck loader out as part of it (H2).
4. Fix the address default and test the hosted case (M1).
5. Decide the real-time path in an ADR, with an isolation spike (H4).
6. Put Navidrome and the benchmark behind one task (M3).
7. Begin stage 2 against the port from step 3.

Steps 2, 4 and 6 are small and independent. Step 3 is the one that changes what the later stages cost.

## What this review did not do

- It did not run the Navidrome suite or the latency benchmark; their figures are quoted from the committed README.
- It did not test the deployed site, the mixed-content case, or any browser but the gate's Chrome.
- It read `main` through diffs, file sizes and ADRs 0012 and 0013, not line by line.
- It did not measure memory; the figures in H4 are arithmetic from 48 kHz stereo float samples.
- It is a self-review by the agent that wrote much of this branch. No independent reviewer has checked it.

## Sources

- `MLEKO-HANDOFF.md`, 7 December 2026, held outside the repository.
- [ADRs 0001 to 0011](../adr/), and 0012 and 0013 on `main`.
- The [latency benchmark](../../apps/playground/bench/README.md).
- `git merge-tree --write-tree opensubsonic main` for the trial merge.
