# Audio work off the page's thread, by Effect's workers

Accepted, 18 December 2026. All three steps are done: track analysis and decoding as a track arrives are built, and the picture is measured. What each found is below. It adds a dependency, `@effect/platform-browser`, and moves the Player's heaviest audio work into workers that speak Effect's own RPC.

## Context

The Player draws its picture on the page's own thread, and that thread also runs most of the work a track needs before and while it plays:

- **Decoding as a track arrives** ([ADR 0032](0032-listening-like-a-streaming-service.md), slice 4a). WebCodecs' `AudioDecoder` decodes off the thread, but its output callback runs on the page. There each piece is trimmed, mapped and copied. A track at another rate than the device's is then resampled.
- **The streaming resampler** ([ADR 0033](0033-audio-at-the-devices-rate.md), step 5). It is a windowed sinc of 64 taps at the lower rate. On an Apple M4 Pro a second of stereo audio costs about 4.4 ms of the page's thread in Chrome, so a four-minute track costs about 1.1 s. (This was first written as 12 ms and 3 s, from ADR 0033's figure, which was wrong; see step 3.) Over a good link the whole of that comes within the 1.5 s the file takes to arrive, competing with the picture's frames.
- **Track analysis** (tempo, beat grid and waveform) already runs in a worker: [`track-analysis.ts`](../../apps/playground/src/track-analysis.ts). That worker is made by hand. It is a `new Worker`, with messages posted and answered by `onmessage` and errors read from a bare event. Effect only scopes it.

**What was measured.** A 48 kHz track resampled as it streamed held no task of the page for 50 ms or more, because the work comes in small pieces. Nothing has yet measured what the picture loses while a track arrives. A dropped frame needs no long task; many short ones will do.

**What Effect has.** Effect 4.2.1, which the Player already uses, has two layers for workers:

- **`effect/workers`.** A `Worker` sends messages and runs a handler for each one that comes back, and a `WorkerRunner` answers them in the worker. Its messages are `unknown`: no schema, no request ids, no way to tell one call's reply from another's.
- **`effect/rpc` over a worker.** `RpcClient.layerProtocolWorker` and `RpcServer.layerProtocolWorkerRunner` carry Effect's typed RPC over that transport.
  - Each request and reply is checked by its `Schema`.
  - Calls carry ids, and interrupting a call on the page interrupts it in the worker.
  - A call may answer with a stream (`stream: true`).
  - A schema wrapped by `Transferable.schema` puts its `ArrayBuffer`s in `postMessage`'s transfer list, so samples move without a copy.

  A call's payload cannot be a stream: only its answer can.

Both are platform-neutral. The browser's half, `BrowserWorker.layer` for the page and `BrowserWorkerRunner.layer` in the worker, is in **`@effect/platform-browser`**, which the Player does not have. Version 4.2.1 is published. It depends on nothing but `effect` (a peer, `^4.2.1`). All of these modules are marked unstable by Effect.

**What a worker can do here.** Chrome gives a dedicated worker `AudioDecoder`, and it takes both MP3 and FLAC there. This was checked on 18 December 2026 with `AudioDecoder.isConfigSupported` from inside a worker in the test browser. TypeScript's worker library does not yet declare it.

## Decision

**The Player adds `@effect/platform-browser`,** pinned exactly at the `effect` version it uses, as it pins `effect` itself: 4.2.1 today. The two move together.

**Audio work goes to workers by Effect's RPC, not by bare `effect/workers`.** Each worker's calls are a `RpcGroup` of schemas, one source of truth shared by the page and the worker. Samples cross as transferred buffers.

**One module of the Player's own owns the wiring.** It holds the groups, spawns the workers, and gives the rest of the Player plain Effects and Streams. Nothing outside it imports `effect/rpc`, `effect/workers` or `@effect/platform-browser`. While Effect calls these modules unstable, a change to them is a change to that one module.

**The page owns each worker's lifetime.** `BrowserWorker.layer` does not terminate the dedicated workers its spawner makes. Closing the protocol asks the worker to close itself, which an idle one does. A busy one reads that only once its work is done. So the scope that makes a worker also terminates it, as `track-analysis.ts` does today.

**What moves, in order:**

1. **Track analysis, first,** because it is one request and one answer. The hand-made protocol becomes one call: `Analyse`, given a channel's samples, transferred, and its rate, answering a `TrackAnalysis`. Its failures become a schema'd error in place of a bare event. This proves the dependency, the bundling of a module worker by Vite, and transfers, on work whose output the gate already checks.
2. **Decoding as a track arrives, with its resampling.** The decoder moves to a worker of its own, one for each track that streams.
   - **One call answers with the pieces.** `Decode`, given the track's head and the deck's rate, answers with a stream of pieces at the deck's rate: trimmed, mapped or resampled as today.
   - **Other calls feed it.** A call's payload cannot be a stream, so the encoded frames are sent in calls of their own: `Frames`, a batch of frames as they come, transferred. `End` says there are no more.
   - **One track per worker.** Each worker decodes one track at a time, so these calls need no key but its own.
   - **The page keeps the rest.** It still reads the bytes, splits them into frames, and puts pieces on the deck. The read and its retries stay on the page ([ADR 0016](0016-music-source.md)).
3. **The picture's frame time is measured before and after step 2,** while a resampled track arrives over the good link. The result is written here.

**The gate still holds.** Each step keeps every test that holds the work it moves:

- the decoder comparison and the resampler's tests;
- the timed start, 300 ms over the good link, for a track at the device's rate and one at another;
- the analysis the DJ desk and the picture read.

## Alternatives

- **Leave the work on the page.** It is measured to hold no task for 50 ms. Kept until now for that reason. Rejected now: the cost grows with the track and the link, the picture is drawn on the same thread, and analysis already shows the work belongs off it. Step 3 measures what is gained. If nothing is, this record says so.
- **Use `effect/workers` alone, without RPC.** It needs no schemas. But its messages are `unknown`, and the Player would write its own request ids, its own replies, its own errors and its own interruption. Those are what RPC gives.
- **Write `postMessage` protocols by hand,** as analysis does today. No dependency. But every worker gets its own protocol, its own error handling, and no types across the boundary. There would soon be two, with more to come.
- **A library such as Comlink.** Small and mature. But it is not Effect: no schemas, no interruption, no streams, and a second way to cross into a worker beside Effect's own.
- **Resample in the platter's worklet.** [ADR 0033](0033-audio-at-the-devices-rate.md) rejected it: it puts a 64-tap filter in the real-time loop of every track.
- **Hand the worker the response's `ReadableStream`,** which Chrome can transfer, and decode all in it. It would take the most work off the page. Rejected for now: the read's retries, resuming from the last byte, are Effect code on the page, and would have to move with it.

## Consequences

- **A dependency.** It is Effect's own, it brings nothing else, and it moves in step with `effect`. Its modules and RPC's are marked unstable, so an Effect upgrade may change them. The one wiring module is where that lands.
- **Startup costs.** A worker costs a module load before its first answer. For analysis, that cost is behind a playing deck. For decoding, it is in front of the first sound, so step 2 must keep the 300 ms start. Making the worker before the track is picked is the remedy if it does not.
- **Copies.** Samples crossing into a worker are transferred. A piece coming back is transferred too, and then copied once into the deck's room, as today.
- **Testing.** A worker's code still runs as plain functions in unit tests. The RPC handlers are thin. The browser tests run the real workers.

## How it is built

1. Add `@effect/platform-browser` 4.2.1, and the wiring module with its first group, `Analyse`. Move analysis onto it, and remove the hand-made protocol. The gate passes.
2. Add the decoding group, `Decode`, `Frames` and `End`, and its worker. Move `decodedPieces`'s work into it. The decoder comparison, the resampler comparison and the timed starts pass.
3. Measure the picture's frame time during a resampled track's arrival over the good link, before and after step 2, and write it here.

## Step 1, track analysis, 18 December 2026

- **Track analysis runs by Effect's RPC.** `@effect/platform-browser` 4.2.1 is added to the Player, pinned. The calls' schemas are in [`audio-rpc.ts`](../../apps/playground/src/audio-rpc.ts), and the page's side is in [`audio-workers.ts`](../../apps/playground/src/audio-workers.ts). The worker, [`track-analysis-worker.ts`](../../apps/playground/src/track-analysis-worker.ts), serves `Analyse` by `RpcServer` over `BrowserWorkerRunner`. The hand-made protocol is gone.
- **One worker for each analysis, as before.** It is made for the call, answers once, and ends with the call's scope. A worker that cannot start fails the call, and the load says "The track analyser could not start", as it did. The test that refuses the worker's script still passes, well inside its 10 s.
- **The samples are transferred into the worker.** The page gives the worker a copy of the first channel, as before, and its buffer moves without a second copy.
- **The worker's script grows a little.** It already carried Effect, by way of effect-knobs. It is 516 KB, 163 KB gzipped, against the live one's 486 KB and 154 KB.
- **The tests can fail.** With the worker made to find no tempo, and with the answer's schema broken, three of the DJ and tempo-matching tests failed each time.
- **An idle worker closes itself.** When the page closes the protocol, Effect's runner closes its own worker. So the check that the worker is gone after it answers, added to [`ranged-start.spec.ts`](../../apps/playground/browser/ranged-start.spec.ts), holds with or without the page terminating it. The page's `terminate` is for a busy worker, such as an analysis a newer load interrupts. No test yet reaches that case.

## Step 2, decoding as a track arrives, 18 December 2026

- **A track that streams is decoded in a worker.** [`audio-decode-worker.ts`](../../apps/playground/src/audio-decode-worker.ts) runs `decodedPieces` as it was: WebCodecs' decoder, the trim, the FLAC mapping and the resampler.
  - **The page feeds it.** `decodeInWorker` in [`audio-workers.ts`](../../apps/playground/src/audio-workers.ts) sends the frames as they come, a network read's batch to each `Frames` call, their bytes transferred. Then it sends `End`.
  - **The pieces come back by transfer.** `Decode` answers with them, transferred. A mono piece is sent as its left side alone, since one buffer cannot be transferred twice.
  - **The worker holds at most 4,096 frames.** Past that, the page's next batch waits.
- **It needs two calls at once.** Effect's worker pool takes one call at a time unless told otherwise. `Decode` runs for the whole track, so the first `Frames` waited behind it for ever. The decoder's pool takes two calls, the stream and one feeding call.
- **A worker made when the track is picked cost the start.** Over the good link, five runs each, a start was ready 127 to 207 ms after it was asked for, against 87 to 92 ms decoded on the page. The resampled one took 130 to 191 ms. One run held the page for 52 ms.
- **So one decoder is kept ready.** Making a worker ahead does not help on its own. It says it is ready as soon as it starts, and a page not yet listening misses that, so its connection waits for ever. So the worker and its connection are made ahead together, and a `Ready` call must be answered before a decoder counts as connected.
  - **When:** the library makes one when it connects, before any track is picked. A streamed track takes it, and taking it starts the next.
  - **Its end:** the track's stream closes its scope.
- **With one ready, the start is as quick as on the page.** Over the good link, five runs each:

  | Good link                       | Decoded on the page | Worker made at the pick | Worker kept ready |
  | ------------------------------- | ------------------- | ----------------------- | ----------------- |
  | Ready, at the device's rate     | 87–92 ms            | 127–207 ms              | 89–93 ms          |
  | Ready, resampled from 48 kHz    | about 93 ms         | 130–191 ms              | 102–104 ms        |
  | The whole track in place, after | 703 ms              | 861–1,249 ms            | 671–710 ms        |
  | Longest task on the page        | none of 50 ms       | 52 ms, once             | none of 50 ms     |

- **A decoder is given up on when it does not answer.** A worker can die while it waits, or while it starts, and nothing says so: whoever waits for it waits for ever.
  - **When it is taken,** the decoder kept ready is asked `Ready` again, with 500 ms to answer. One that does not answer is ended, and another is made at the pick.
  - **When it starts,** a new worker has 3 s to answer `Ready`. One that does not counts as one that cannot start, so the track is decoded on the page.
  - **Each has a test that fails without it.** One test closes the waiting worker before the pick, and the track streams by a new decoder. Another serves a worker script that closes at once, and the track streams decoded on the page. With the check on taking removed, the first test's load hung; with the bound on starting removed, the second's did.
  - **Found by the gate.** The first form of the first test sometimes closed the worker before it had answered, under the gate's load. The load then hung, which showed that starting needed its own bound.
  - **They cost nothing measurable.** Over the good link, starts took 90 to 95 ms, and 90 to 103 ms resampled.
- **Where no worker can start, the page decodes as before.** The track still streams, and the log says why. The `Ready` call is what makes this possible: without it, a worker that could not start was found only when the track's pieces were asked for, past the point where the page could take over.
- **The tests can fail:**
  - with the pool taking one call at a time, six of the streamed-start tests failed;
  - with the worker dropping the frames it was sent, six failed;
  - with the fallback to the page taken away, the test that refuses the worker's script failed.
- **Sizes:** the decoding worker's script is 169 KB, 55 KB gzipped. The page's own script grew by 2 KB.
- **Left for step 3:** what the page's thread still does while a track arrives is reading the bytes, cutting them into frames, and copying each piece into the deck's room. Step 3 measures the picture's frames.

## Step 3, the picture while a track arrives, 18 December 2026

The track was the 48 kHz one the Player resamples, 122 s long, over the good link, with the deck playing and the picture drawing. Decoding on the page was had in the same build by refusing the decoding worker's script, so the page took over, as it did before step 2.

- **The picture lost no frames either way.**
  - At full speed, five runs each: every frame came 16.7 ms after the last, with no frame skipped, while the track arrived.
  - With Chrome's CPU slowed fourfold, three runs each: the picture drew at 39 to 42 frames a second either way, with 33 ms between frames at the 95th percentile.
  - Chrome gives the picture's frames priority over other work. The work of decoding comes in pieces short enough to fit between frames.
- **What decoding on the page cost was the track's arrival.**
  - At full speed, the whole track was in place about 0.4 s sooner with the worker.
  - Slowed fourfold, the whole track took 94 to 104 s to arrive decoded on the page, barely ahead of playback, against 2.3 to 2.5 s with the worker. A start was ready 1.5 to 4.4 s after the pick on the page, against 0.7 s with the worker.
- **A profile of the page's thread** over the same window, at full speed, found:
  - about 1,300 ms of script decoding on the page, and 485 ms with the worker;
  - one function, gone with the worker, took 510 ms of it. The script is minified, so it is named here by elimination: the resampler.
  - The profiler slows what it watches, so these are larger than the work itself. ADR 0033 then gave 12 ms a second of audio, which would make 1.5 s for this track. Timed on its own in Chrome, on 19 December 2026, the resampler costs 4.4 ms a second, 0.54 s for this track, which agrees with the profile. ADR 0033 is corrected.
- **The probe that came first was wrong.** A task posted every 4 ms found the thread held 250 to 350 ms either way. Work run while its timer waited was not seen, and the profile was. It is not kept.
- **A test keeps the gain.** With the CPU slowed fourfold and the picture drawing, the whole resampled track must arrive within 10 s. It arrived in 1.7 to 2.6 s over five runs. With the decoding worker refused, it failed.
- **The limit of the slowed measure.** Chrome's throttle slows only the page's own thread, not its workers. A slow machine slows its workers too, but on another core, beside the picture rather than against it.

## A FLAC the worker could not be handed, found 19 December 2026

- **What happened:** from step 2 until this was found, no FLAC from the library could be decoded in the worker. The track's head crossed to the worker by a schema that named its FLAC description block as a bare `instanceOf`, which Effect's RPC cannot send. The `Decode` call failed while it was sent: the client logged the failure, and the call never ended. The Player waited at "Decoding".
- **The fix:** the block now crosses as `Schema.Uint8Array`, a copy. The page keeps its own, to decode on the page if the worker cannot. [ADR 0032](0032-listening-like-a-streaming-service.md) has the details, under "24-bit FLACs".
- **What it shows of the fallback:** decoding falls back to the page only when no worker can be had. A call that fails once a worker has been taken is not caught, and the track never becomes ready. Closed on 19 December 2026: see "A worker that fails a track" below.

## A worker that fails a track, 19 December 2026

- **Two ways a worker could fail a track unsaid.**
  - **A worker that dies quietly gives nothing back.** Closed partway through a track, it left the Player saying the track was ready, 20 s on, with the rest never decoded.
  - **A call its transport cannot carry dies, not fails,** as the FLAC description did. The load path reports a failure, not a defect, so the load ended and the Player said "Decoding" for ever.
- **The track's pieces are watched,** by `watched` in [`audio-workers.ts`](../../apps/playground/src/audio-workers.ts).
  - **Silence:** once frames have been sent to the worker, a piece must come back within 5 s, or the pieces fail: "the decoding worker stopped answering". A worker decodes a batch in milliseconds.
  - **Waiting for frames that have not come is not silence:** a slow link is not taken for a dead worker.
  - **A defect** from the worker's stream becomes a failure, "the decoding worker failed", and the defect is logged.
  - **A piece's arrival is noted a batch at a time,** by `Stream.mapArray`. Noted by `Stream.tap`, an effect for each piece, the step 3 test of a page slowed 4× had the whole track in anywhere from 0.9 s to over 10 s, and failed 2 runs in 5; on main it took 2.6–3.1 s. Noted a batch at a time, it took 2.2–3.4 s, and 8 runs in 8 passed. The watch had not fired in the slow runs.
- **What the listener sees:**
  - **Before the deck is ready,** the load fails with that message.
  - **After it is ready,** the deck keeps what came and says "only its first N s arrived (…)", as where the network breaks.
  - **Nothing is decoded on the page instead.** The frames already sent were moved into the worker, not copied, and are gone from the page. Decoding on the page would mean keeping a copy of every frame, or reading the track again. Neither is done until a failure in use shows it is needed.
- **Tests:**
  - in [`audio-workers.test.ts`](../../apps/playground/src/audio-workers.test.ts), on Effect's test clock:
    - silence after frames fails at 5 s, not before;
    - waiting a minute for frames that have not come does not fail;
    - a worker that answers every 4 s for two minutes is never cut off;
    - a defect becomes a failure.
  - Removing each guard in turn failed exactly its test.
  - In the Player, a test closes the decoding workers once the deck is ready on a track still arriving. The Player says the track stopped short, with the worker's message, and keeps what came. Without the watch, it failed.
  - With the FLAC fault put back, the Player says "the decoding worker failed", where before it said "Decoding" for ever.

## What would show it

- No hand-made `postMessage` protocol is left in the Player.
- The page's thread does no decoding or resampling while a track arrives.
- The timed starts stay within 300 ms over the good link.
- Step 3's measurement shows the picture's frames no worse than before, and says by how much better. It did: no worse, and no better, since Chrome kept the frames either way; the gain was the track's arrival on a slow page, 2.5 s against 100 s.

## To be reviewed when

Effect marks its worker or RPC modules stable, or changes them; a browser without `AudioDecoder` in workers has to be served; or step 3 finds no gain.
