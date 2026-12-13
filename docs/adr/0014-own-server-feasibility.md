# Mleko's own server: feasibility of Alchemy Domain and ranged R2

Accepted as a spike result, 12 December 2026. It answers two questions the [architecture review](../reviews/2026-12-12-architecture-review.md) put in front of stage 2 of the handoff. It does not decide the server's design.

## Context

Mleko's own music server is the product; Navidrome and other OpenSubsonic servers are a supported second source. The handoff names the stack for that server: a Cloudflare Worker, R2 for the files, Durable Objects through `@alchemy.run/domain` for what happens to them, and D1 for what is read. It also says to stop and report if Alchemy Domain does not work on the pinned versions.

Two things were unproven and either could have stopped stage 2:

1. Whether Alchemy Domain runs on the versions pinned here, and on this machine with nothing deployed.
2. Whether a Worker can stream a track from R2 by byte range in a form a browser on another origin can use. The [latency benchmark](../../apps/playground/bench/README.md) found that Navidrome does not let a page read `Content-Range`, which is what blocks a ranged start today.

## What was built

A new project, [infra/server](../../infra/server), with one Worker:

- [library.ts](../../infra/server/src/library.ts): a model of one aggregate, `Track`, with an `ImportTrack` command, a `TrackImported` event and a `TrackSummary` view.
- [range.ts](../../infra/server/src/range.ts): a pure reading of the `Range` header.
- [worker.ts](../../infra/server/src/worker.ts): `PUT` stores a file in R2 under its content's hash and records the track; `GET` reads the view and streams the audio.

It has no deploy script and has never been deployed.

## Findings

**Alchemy Domain works here.** `@alchemy.run/domain` is published at `2.0.0-beta.88`, the version the Alchemy catalog already pins, and accepts Effect 4.2. Its other peers are optional and were not installed. Three stories pass in memory under the workspace's vitest. `alchemy dev` then ran the same model in workerd on Durable Objects, with a simulated R2 bucket, in about five seconds, with no Cloudflare login and no network resource created. A track imported before a restart was still there after it.

**Ranged R2 works, across origins.** Checked byte for byte against the source file with a 24,812-byte MP3:

| Request | Answer |
| --- | --- |
| No range, and `HEAD` | 200, `Accept-Ranges: bytes`, the file's length and ETag |
| `bytes=0-999` | 206, `Content-Range: bytes 0-999/24812`, the same 1,000 bytes |
| `bytes=5000-` | 206, the rest of the file |
| `bytes=-700` | 206, the last 700 bytes |
| A start at the file's end | 416, `Content-Range: bytes */24812` |
| Two ranges at once | 200 and the whole file, as the RFC allows |

A page on a different origin, in Chrome, sent the `Range` header and read `Content-Range`, `Content-Length`, `Accept-Ranges` and `ETag` from the 206. That needs the Worker to name them in `Access-Control-Expose-Headers`, which it does.

**The model behaves as declared.** Importing the same file twice records nothing new. A different file for a track already imported is refused, and the Worker answers 409.

## Decision

Stage 2 goes ahead on the stack the handoff names. Neither question is a blocker.

## What this did not show

- **Nothing ran on Cloudflare.** Every result is from workerd on one machine. Durable Object limits, R2 latency and cost, and deploy behaviour are untested.
- **No D1.** The read side is a Domain view only. A projection into D1, and a query across tracks, are not built.
- **No authorisation.** Anyone who can reach the Worker can import and fetch. CORS is open to every origin.
- **Not OpenSubsonic.** The routes are the spike's own. The existing client was not pointed at it.
- **Imports are not safe to fail.** The file is written to R2 before the track is recorded, so a refused or failed import leaves a file no track names. The handoff's `pending → uploaded → verified → committed` lifecycle is not there.
- **Uploads are read into memory** to hash them. A real track needs a streamed upload.
- **Each audio request costs two R2 operations**, a `head` for the size and a `get` for the bytes.
- **No conditional requests.** `If-Range`, `If-None-Match` and the rest are ignored.
- **No audio was decoded from it.** The check was on bytes and headers, not on a Player starting a track from a range.

## Consequences

- The workspace gains `@alchemy.run/domain` in the `infra` catalog, at the same version as the rest of Alchemy, so they move together.
- `infra/server` is checked by `bun run check`: its types, and its 20 tests.
- The next step for the Player is unchanged from the review: a `MusicSource` port. This server can now be one of its two sources, and unlike Navidrome it can serve a track's opening by range.
- Deploying this, even to a personal stage, creates a bucket and Durable Objects on the Cloudflare account. It waits for an explicit decision, and for authorisation to be in place.
