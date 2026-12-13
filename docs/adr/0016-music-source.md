# One port for where music comes from

Accepted, 12 December 2026. It closes the top finding of the [architecture review](../reviews/2026-12-12-architecture-review.md) (H1), and settles what a track's identity is, which [ADR 0015](0015-listener-log.md) was waiting on.

## Context

The Player reached a library through one seam: a function that took a whole `File`. To satisfy it, the OpenSubsonic client downloaded an entire track before a deck saw a byte, and the Player knew it was talking to OpenSubsonic. Two things could not be built on that:

- Mleko's own server ([ADR 0014](0014-own-server-feasibility.md)) would have had to be wired into the Player a second time.
- A track could not start until all of it had arrived, though a deck needs only its opening to play.

## Decision

**The Player knows a `MusicSource`, and nothing about the server behind it.** The port is in [music-source.ts](../../apps/playground/src/music-source.ts): a source has an id and a name, says whether it gives byte ranges a page can read, and answers four things: search, one track's details, its cover, and its audio, whole or by range.

There are two adapters:

- [source-opensubsonic.ts](../../apps/playground/src/source-opensubsonic.ts), for Navidrome and its kind. It says it gives no ranges, because Navidrome does not let a page on another origin read which part it sent.
- [source-mleko.ts](../../apps/playground/src/source-mleko.ts), for our own server as far as it goes today. It gives ranges.

**A deck takes audio as it arrives.** A source that gives ranges is asked for a track's first mebibyte and a half. The deck decodes an opening from that and is ready to play. The rest is asked for behind it, once, from where the head ended. A source without ranges sends the whole file as before. A picked file goes the same way as it always did.

**A rest that never comes leaves the opening, and says so.** A deck is already playing the head when the rest is asked for, so a rest that does not come is asked for twice more, a little later each time. If it still does not come, or will not decode, the track is told its opening is all there is: the needle ends where the opening does and no longer waits. The load is marked failed, saying how many seconds arrived and why. The deck keeps the opening, since it is already playing it.

**A library is found by its address alone.** An OpenSubsonic server is tried first. If one is there and refuses the login, that is the answer. If the address is no such server, it is asked whether it is one of Mleko's own.

**A track has two kinds of name.**

- Its key is its source and that source's id for it, as `source#id`. This is what a star or a playlist names. It is exact, and means nothing on any other source.
- It may also carry names that hold anywhere: a MusicBrainz recording id, which OpenSubsonic gives where the file was tagged with one, and the SHA-256 of the file, which our server stores every file under. Two tracks that share one of these are the same recording.

So a star made against Navidrome does not silently become a star on our server. Carrying it across is a deliberate step that matches tracks by the names that hold anywhere, and it is not built yet.

## Evidence

- In the Player against the local server, a 32.7 MB FLAC was ready to play 164 ms after it was asked for, having fetched 1.5 MB. The opening was 7.6 s of audio. The whole 240 s joined it at 685 ms. This is one run on one machine with no network between them, so it shows the order of events and not a speed.
- A browser test in the gate, [ranged-start.spec.ts](../../apps/playground/browser/ranged-start.spec.ts), serves a 4.9 MB track from a stand-in server and checks that the deck is ready on the head alone, that the rest is asked for once from where the head ended, and that the track then grows.
- In the same file, a track whose rest is never sent is silent before Play and sounds after it, on its head alone; and the rest is asked for three times before the load is said to have failed, with the opening still on the deck.
- Unit tests cover the Mleko adapter against a stand-in that reads `Range` with the server's own code, the fall-through from OpenSubsonic to our server, and the opening cut from a file's head.
- The existing library tests and browser tests pass on the port, so Navidrome behaves as before.

## What this did not show

- **A real network.** Nothing measured how much sooner a track starts over a slow link. The benchmark in `apps/playground/bench` measures Navidrome only.
- **A rest that stalls.** A rest that is refused is retried and then given up. One that starts and then hangs has no time limit, and the needle would wait at the opening's edge.
- **Playing to the end of a lone opening.** That the needle ends there is shown at the track's own level, and by the platter's tests. No browser test plays an opening through to its end.
- **Navidrome with ranges.** The OpenSubsonic adapter never asks for one. A server that exposes `Content-Range` could, and nothing discovers that yet.
- **Our server is still a spike.** Its search, added since in [ADR 0017](0017-track-list.md), is by title, artist and album. It has no login, so the library panel's username is asked for and ignored. It names itself "spike" to every player.
- **Stars across sources.** The names that hold anywhere are carried on a track and used by nothing.

## Consequences

- The server gained an answer at its root saying what it is, and allows the trace headers Effect's HTTP client sends, which a browser asks leave for. Without the second, every request from the Player was refused before it was sent.
- The whole track is still held in memory, twice while it is decoded. Ranged starts do not change that; an encoded-byte cache and a streaming decoder are the review's H4, and are untouched.
- The deck loader still lives in the Player's entry file (H2). It now takes a picked file or arriving audio, which is the seam it needs to be lifted out along.
- When stars are wired into the Player, a star records the track's key, and the names that hold anywhere as they were known when it was made.
