# Listening like a streaming service

Accepted, 17 December 2026. Its first slice, measuring, is built, and the baseline is below. It answers, for the Player and our own server, the [architecture review](../reviews/2026-12-12-architecture-review.md)'s finding H4: that the real-time path is undecided and unrecorded. It does not take up H4's DJ items: commands timed to a sample, and headroom or a limiter. Those belong to the DJ desk, and wait for an ADR of their own.

## Context

A listener comes to the Player with a bar set by the streaming services they already use:

- A track sounds as soon as it is pressed.
- The next one follows with no gap.
- A track heard once plays again without waiting, and without the network.
- A slow connection makes a track start later; it does not make it stop.

Mleko clears the first of these on one machine, and has not tried the rest.

**What is built.** A deck starts on a track's opening ([ADR 0016](0016-music-source.md)). It asks our server for the first 1.5 MiB, decodes that, and plays, while the rest is fetched behind it. In stage 3's benchmark, with Navidrome on the same machine, a four-minute FLAC was ready in 256 ms at the median and 274 ms at worst, and an MP3 in 136 and 163 ms. Play to sound was about 23 ms. Today's walk through the Player against a local server showed the same order of events: the head came in 12 ms, the rest in 43 ms.

**What is not.**

- **No real network has been measured.** Every number above is over loopback. The FLAC's whole 32.7 MB arrives in a quarter of a second. A phone on a train is a different thing.
- **The benchmark measures Navidrome only,** and runs only by hand (`MLEKO_BENCH=1`). A change that slowed a track's start would pass the gate.
- **Nothing is cached.** Our server sends a track's audio with no `cache-control` at all. The audio is kept under its own content's hash and never changes, but the browser is not told so, and every play fetches it again. Pictures, kept the same way, are already marked immutable for a year.
- **Nothing plays on.** The Player has no queue. When a track ends, the deck stops. An opened album is a list, not something to play through.
- **Memory grows with the track.** A track is decoded whole and copied to the deck's worklet: about 92 MB a copy for four minutes, and two copies a deck (H4).
- **A gap in the audio goes uncounted.** If the deck reaches audio not yet decoded, it plays silence, and nothing records it.

## Decision

**The Player sets four targets, measured, before it builds toward them.** Each is judged by the benchmark's p95, the slowest of its seven runs, on the production build, over two networks the browser is made to imitate. A "slow" link is 1.6 Mbit/s with 150 ms of round trip, the profile Chrome's tools call slow 4G. A "good" link is 20 Mbit/s with 40 ms.

| Target                   | Good link                           | Slow link                   | Measured from                                                    |
| ------------------------ | ----------------------------------- | --------------------------- | ---------------------------------------------------------------- |
| **Sound after a press**  | 300 ms                              | 1.5 s                       | A track picked in the library, to the deck sounding              |
| **No gap to the next**   | No more silence than the files hold | The same                    | One track's last sample to the next one's first, played in order |
| **A track heard again**  | 150 ms                              | 150 ms, and with no network | A track played before, picked again                              |
| **No stop once playing** | No silence the file does not hold   | The same, for a whole track | The deck's own count of blocks it played with nothing to play    |

The numbers are a first guess at "feels at once" and "feels like a service". The first slice measures how far from them we are. The numbers stay fixed until something is measured against them, and then are changed only by amending this record.

**They are built in this order, each a slice of its own:**

1. **Measure.**
   - The benchmark runs against our own server as well as Navidrome, on both links, by the browser's own network throttling.
   - The deck counts underruns: blocks it played with nothing to play.
   - The good-link start becomes a check in the gate, against a stand-in server, with a budget loose enough not to flake and tight enough to catch a start that waits for the whole file. The rest stays a benchmark run by hand.
   - The baseline is written into this record before the next slice is built.
2. **Cache what never changes.**
   - Our server marks a track's audio as it already marks a picture: private, immutable, for a year. The browser's own cache then serves a track played again.
   - The Player keeps the encoded bytes of the tracks it has played, in the browser's storage under the server's id and the track's file hash ([ADR 0031](0031-a-track-on-any-source.md)), up to a size the listener can see and clear. A track found there is not fetched at all, network or none.
   - Navidrome's audio is cached the same way, under its source and id, since it gives no file hash.
3. **Play on.**
   - A list the listener plays from, an album above all, becomes the queue, and the next track follows the one that ends.
   - The next track's head is fetched and decoded while the current one has 30 seconds left, so that it is ready before it is needed.
   - The two are joined in the deck with no gap the files do not hold.
4. **Bound the memory,** and only if the measurements ask for it. A track is decoded a piece at a time, by WebCodecs where the browser has it, and the deck holds a few seconds ahead of the needle, not the whole track. This is the largest change, and the one the review warned is costly to undo. It waits for a measured reason: a slow link that underruns, a long mix that runs out of memory, or a phone that cannot hold two decks.

**Shared buffers and one mixing worklet wait for a measured need,** as H4 advised. So does cross-origin isolation, which they would need. Nothing in slices 1 to 3 needs any of them.

## Baseline, 17 December 2026

Our own server on the same machine, with the link imitated by Chrome. The machine is an Apple M4 Pro on macOS 26.6.2, with Chrome through Playwright 1.65.0, on the production build. The tracks are the benchmark's four-minute pink noise: a 32.7 MB FLAC and a 9.6 MB 320 kbit/s MP3. The cache was off, and each of seven runs started on a fresh page. Navidrome was not measured: its benchmark needs Docker, which was not running.

| Our own server  | Sound after a press, p50 / p95 (ms) | Target (ms) | Silence in the first 30 s of play |
| --------------- | ----------------------------------- | ----------- | --------------------------------- |
| Good link, FLAC | 758 / 978                           | 300         | 4.4 s (1,663 blocks)              |
| Good link, MP3  | 788 / 829                           | 300         | none                              |
| Slow link, FLAC | 8,237 / 8,300                       | 1,500       | 22.4 s (8,393 blocks)             |
| Slow link, MP3  | 8,312 / 8,806                       | 1,500       | 3.9 s (1,465 blocks)              |

"Sound after a press" is a track picked to the deck ready, plus Play to the deck sounding, which took about 1 ms. The output device adds about 22 ms more after that, as stage 0's benchmark found. A block is 128 samples, 2.7 ms.

What it shows:

- **No case meets its start target, and the opening is why.** A deck asks for 1.5 MiB before it starts. Over the good link that alone takes 0.67 s, and over the slow link 7.9 s: most of every number above. A start that meets the targets needs a smaller opening, or one sized to the link, and the opening must still hold enough audio to play while more arrives.
- **Every case but one starves, and the whole-file decode is why.** The deck plays the opening, about 7.7 s of the FLAC and about 26 s of the MP3, and then has nothing until the whole of the rest has arrived and been decoded at once. Over the good link the FLAC's rest takes about 12.5 s to arrive. Over the slow link the MP3's takes about 40 s, and the FLAC's over two and a half minutes. So "no stop once playing" cannot be met by slices 2 and 3. It needs the rest decoded a piece at a time as it arrives, which is slice 4's work. The measurement has given slice 4 its reason.
- **Play itself is not the problem:** about 1 ms, and the device's own latency.

The gate now holds the start's shape. `browser/ranged-start.spec.ts` serves a 5 MB track from a stand-in server at the good link's pace, and requires the deck to be ready within 1.5 s. With the deck made to wait for the whole file, the check failed at 2.4 s, as it should.

## A smaller opening, tried, 17 December 2026

The baseline's first finding was that the 1.5 MiB the deck asks for before it starts sets every start time. So the same benchmark was run twice more, with the opening cut to a half and to a quarter. The head shrinks less than the opening: it keeps 512 KiB of room for tags and cover art, which come before the audio. Everything else was as in the baseline.

| Our own server  | Start p95, 1 MiB opening (1.5 MiB head) | Start p95, 512 KiB (1 MiB head) | Start p95, 256 KiB (768 KiB head) |
| --------------- | --------------------------------------- | ------------------------------- | --------------------------------- |
| Good link, FLAC | 978 ms                                  | 773 ms                          | 611 ms                            |
| Good link, MP3  | 829 ms                                  | 572 ms                          | 497 ms                            |
| Slow link, FLAC | 8.3 s                                   | 5.6 s                           | 4.3 s                             |
| Slow link, MP3  | 8.8 s                                   | 5.7 s                           | 4.3 s                             |

| Silence in the first 30 s | 1 MiB opening | 512 KiB | 256 KiB |
| ------------------------- | ------------- | ------- | ------- |
| Good link, FLAC           | 4.4 s         | 9.2 s   | 11.0 s  |
| Good link, MP3            | none          | none    | none    |
| Slow link, FLAC           | 22.4 s        | 26.3 s  | 28.1 s  |
| Slow link, MP3            | 3.9 s         | 17.0 s  | 23.6 s  |

**The opening stays at a mebibyte.**

- **A smaller one starts sooner,** by up to 0.37 s over the good link and 4.5 s over the slow one.
- **It goes silent for longer.** The rest still plays only once all of it has arrived, and that takes no less time, so less opening means more waiting. The slow link's MP3 would go from 3.9 s of silence to 23.6 s. A listener would hear the track start sooner and then stop for most of half a minute.
- **It still meets no start target.** Even the quarter opening's head takes 0.3 s over the good link and 3.9 s over the slow one, most of it the room kept for tags.

So the order changes. The opening can shrink only once the rest plays as it arrives, which is slice 4. With that built, the head can also stop keeping blind room for tags, by reading where the audio starts before asking for it. Slice 4 comes next, before the cache and the queue.

## Alternatives

- **Build the handoff's whole real-time engine first:** a decoder worker, an encoded-byte cache, shared ring buffers and one mixing worklet. It is the design that clears every target at once. It is also the most code, the hardest to change, and justified so far by no measurement. The present design met stage 3's numbers without it.
- **Use the browser's own `<audio>` element for listening,** and keep the decks for DJing. It streams, seeks and caches by itself, and would clear the first and third targets almost free. But the picture is drawn from the deck's own analysis, and the Player and the DJ desk would then play audio two ways. Every feature built on one would be built again on the other.
- **Media Source Extensions:** streaming in by the browser's own pipeline. It needs the audio packaged for it (fragmented MP4 or WebM). Our files are MP3, FLAC and WAV, so the server would have to repackage them. It gives no samples to the deck's worklet either.
- **Transcode on the server to one small format.** It makes a slow link's start much faster. It costs compute on every play, or storage for a second copy of every file, and gives up the lossless file the listener uploaded. Worth reconsidering only if the slow link's target cannot be met with the original file.

## Consequences

- The gate gains a timed browser check. It is the first check in the gate that can fail for being slow, not for being wrong. Its budget is set from the first slice's measurements, with room for a busy machine.
- The browser's storage of played tracks is the listener's, on their device. It needs a visible size and a way to clear it, which are effect-knobs controls.
- A queue needs controls the Player does not have. The transport's round buttons are Reset, Pause, Resume and Step, and they act on the picture. Next and previous track are new effect-knobs controls, and where they sit beside the picture's own is decided in slice 3.
- Gapless play needs the deck to start the next track at a sample, not when a message happens to land. That is the first of H4's timed commands, built here for listening; the DJ desk's crossfades can use it later.
- Nothing here is promised for Navidrome beyond what its API allows. It gives no byte ranges a page can read, so a Navidrome track still starts only once all of it has arrived, and slices 2 and 3 help it only after a first play.

## What would show it

Slice 1's numbers for both servers on both links, written into this record; then each later slice's numbers against the same benchmark, beside the targets.

## To be reviewed when

The first measurements are in, a target is met or found unreachable without slice 4, or the DJ desk's real-time ADR is written.
