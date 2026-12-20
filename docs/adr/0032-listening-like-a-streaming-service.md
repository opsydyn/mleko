# Listening like a streaming service

Accepted, 17 December 2026. Its first slice, measuring, is built, and the baseline is below. Slice 4a, playing the audio as it arrives, is built, and was measured against the baseline on 18 December 2026. It answers, for the Player and our own server, the [architecture review](../reviews/2026-12-12-architecture-review.md)'s finding H4: that the real-time path is undecided and unrecorded. It does not take up H4's DJ items: commands timed to a sample, and headroom or a limiter. Those belong to the DJ desk, and wait for an ADR of their own.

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
   - Our server marks a track's audio as it already marks a picture: private, immutable, for a year. The browser's own cache then serves a track played again. Since 19 December 2026 it does, for audio asked for by its file's hash: see "A track heard again" below.
   - The Player keeps the encoded bytes of the tracks it has played, in the browser's storage under the server's id and the track's file hash ([ADR 0031](0031-a-track-on-any-source.md)), up to a size the listener can see and clear. A track found there is not fetched at all, network or none.
   - Navidrome's audio is cached the same way, under its source and id, since it gives no file hash.
3. **Play on.**
   - A list the listener plays from, an album above all, becomes the queue, and the next track follows the one that ends.
   - The next track's head is fetched and decoded while the current one has 30 seconds left, so that it is ready before it is needed.
   - The two are joined in the deck with no gap the files do not hold.
4. **Bound the memory,** and only if the measurements ask for it. A track is decoded a piece at a time, by WebCodecs where the browser has it, and the deck holds a few seconds ahead of the needle, not the whole track. This is the largest change, and the one the review warned is costly to undo. It waits for a measured reason: a slow link that underruns, a long mix that runs out of memory, or a phone that cannot hold two decks.
   - The slow link's underruns are that reason for its first half, decoding as the audio arrives, and the order now puts it first. Its second half, holding only a few seconds, still waits for its own reason. See "Slice 4, designed" below.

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

## Slice 4, designed, 17 December 2026

The measurements give slice 4 a reason, but only for half of it. The deck starves because the rest of a track is decoded only once all of it has arrived. Nothing measured runs out of memory. So slice 4 is split:

- **4a, play the audio as it arrives,** is built now.
- **4b, hold only a few seconds,** still waits for a measured reason. The deck keeps the whole decoded track, as it does today, so a hand can pull the record back, a seek can go anywhere that has arrived, and analysis reads the whole track.

### What 4a does

**One request, read as it comes.** The Player asks for the whole file once and reads its body as a stream. Both sources already give their audio as a stream of bytes. The head and the rest are no longer two requests, so the round trip between them goes, and so does the blind room for tags. The reader finds where the audio starts in the bytes themselves. A source that gives byte ranges, our own server, lets a broken read go on from the last byte that came, up to three times as today. A source that does not, Navidrome, starts again from the beginning.

**WebCodecs decodes it, a frame at a time.** The Player splits the bytes into the format's own frames: MP3 frames by their headers, and FLAC frames after its metadata, with its STREAMINFO block as the decoder's description. It hands them to one `AudioDecoder` for the whole track. One decoder holds its state from frame to frame, so the samples run on with no seam: an MP3's bit reservoir carries over, and nothing is decoded twice. Chrome's decoder takes both formats, checked on 17 December 2026 with `AudioDecoder.isConfigSupported`. The decoder gives samples at the file's own rate, not the deck's. Where they differ, each piece is resampled to the deck's rate by a streaming resampler of the Player's own, kept in step across pieces so that they join without a seam. [ADR 0033](0033-audio-at-the-devices-rate.md) decides that rate and that resampler. The resampler was built on 18 December 2026, so a track at another rate than the device's streams too.

**The deck grows the track in place.** The deck learns the track's length up front where the file gives it: a FLAC's STREAMINFO gives its samples, and an MP3's Xing or VBRI header gives its frames. It then makes room for all of the track once, and each decoded piece is copied into place by a new command, `Append`, at the sample it starts on. A track whose file does not say how long it is grows by doubling. The platter already waits at the edge of what has arrived, and counts the blocks it starves in. Today's `Load` sends a copy of the whole track, which done for every piece would copy a four-minute track many times over. `Append` sends only the piece.

**The deck starts on a little, not on a mebibyte.** It is ready once one second of audio has been decoded. Over the slow link, the bench FLAC's second, at its 1.1 Mbit/s, takes about 0.7 s to arrive, and the MP3's about 0.2 s. With the 150 ms round trip, both fit inside the 1.5 s target. Over the good link, both arrive in under 0.1 s. The slow link carries about one and a half times the FLAC's bit rate, so what is ahead of the needle grows as it plays. One second is a first guess, measured like the targets, and changed only by amending this record. A cover picture stored ahead of the audio still costs its own bytes before the first frame; the bench tracks have none. A link slower than the file's own bit rate will still starve, and the deck says so: the Player's status line names the wait, as a streaming service shows a spinner. Waiting longer at the start to avoid that is left for a measured need.

**What is not built in 4a:**

- **A WAV** still comes whole. Its samples need no decoder, and it is rare from a library.
- **A file picked on this machine** still decodes as today. It is all in hand at once.
- **A browser without `AudioDecoder`,** or that refuses the format, keeps today's path: the opening, then the whole.

### What must be proved first

**That the samples match today's.** The first piece of work is a browser test. It decodes the fixtures through `AudioDecoder` and through `decodeAudioData`, and compares them sample by sample. An MP3 decoder may give an encoder's delay and padding that `decodeAudioData` trims. If it does, the Player trims them by the LAME header, as `decodeAudioData` does. Until the two agree, 4a is not built further. A track's cue points and beat grid are kept by time, and must land on the same sample however the track was decoded.

### What the comparison found, 18 December 2026

[`decoders.spec.ts`](../../apps/playground/browser/decoders.spec.ts) decodes each fixture both ways in Chrome and compares every sample. The harness is [`verification/fidelity/decoders.ts`](../../verification/fidelity/decoders.ts), and it cuts each file with the new splitter, [`encoded-frames.ts`](../../packages/audio/src/encoded-frames.ts). Two FLACs, at 44.1 and 48 kHz, and two MP3s, at 320 kbit/s and 96 kbit/s, were compared.

- **A FLAC decodes to the same 16-bit numbers either way, at the same place and the same length.** The two map them to floats differently. `AudioDecoder` gives each as the number over 32768. `decodeAudioData` gives a negative one the same way, and a positive one times 1/32767. Both lose nothing, and they differ by less than one part in 32,767. Mapped as `decodeAudioData` maps them, every sample of both files is the same.
- **An MP3 decodes to the same floats either way,** once trimmed. A frame at a time, the decoder also gives what `decodeAudioData` leaves out:
  - the frame of the encoder's notes ("Info" or "Xing"), which decodes to a frame of silence;
  - the encoder's delay and the decoder's own 529 samples before the track;
  - the encoder's padding after it.

  The LAME extension in the notes says the delay and the padding: 576 and 1,242 samples for the first file. With the notes frame left out and the samples trimmed as they say, every sample of both files is the same, from the first, and the lengths agree.

- **Each test fails when it should.** With the decoder's delay set one sample short, both MP3 tests failed.

So 4a goes on, with two rules:

- **A FLAC's 16-bit samples are mapped as `decodeAudioData` maps them,** so a track is the same samples however it arrives. The sample-exact test of [ADR 0033](0033-audio-at-the-devices-rate.md) then holds for both paths. A 24-bit FLAC's mapping is not yet compared, and stays on today's path until it is.
- **An MP3 is trimmed by its notes.** One without LAME notes stays on today's path. How much `decodeAudioData` trims from such a file is not known, and a seam would come from guessing.

### How it is built, in order

1. The comparison test, and the trim it asks for. Done, 18 December 2026; the splitter it needed is the start of step 2.
2. The frame splitter, for MP3 and FLAC, with property tests. Any cut of a file into pieces gives the same frames as the file whole. Done, 18 December 2026: `arrivingFrames` in [`encoded-frames.ts`](../../packages/audio/src/encoded-frames.ts).
   - **It gives each frame as soon as it can be known whole:** an MP3's with its last byte, and a FLAC's once the next frame's header can be read, at most 16 bytes later.
   - **It decides what a file is only as the whole file would.** Until then it keeps every byte, and a file that ends before it can be placed is handed whole to `encodedFrames`.
   - **A property test** cuts the fixtures, fixtures stopped short, and random bytes at up to 40 places. It ran 5,000 times, and the frames, the head and an MP3's trim always matched the whole file's.
   - **A test byte by byte** tries every place a piece can end. It was needed. Random cuts seldom end within a header's few bytes, and a splitter that read a FLAC header before all of it had come passed the property test but failed this one.
   - **A fault found on the way:** a FLAC's first frame can lie past what has come, behind 8 KB of padding. The splitter let go of bytes it had not yet received there, and every frame after was counted in the wrong place. It now lets go of no more than has come.
3. The deck's `Append` and a length given up front, with tests in `platter.test.ts`. Pieces in any size join to the same samples as one `Load`. Done, 18 December 2026.
   - **`Open` gives the deck room for the track's length, and each `Append` copies its piece in after the last.** Nothing is copied again, where today each `Load` sends the whole of what has come.
   - **`render` is told how much of the room has come,** and treats it as today's `Load` of that much: the needle waits at its edge, and a track still coming is not ended. With `last`, a track that stops short of its room ends where it stops.
   - **A property test** cuts a track into any pieces, delivers them between any blocks, at 1×, 0.93× and 1.5×. Every block's samples, and the needle after it, are the same as a `Load` of the same samples gives. A test at the worklet plays a track sent as `Open` and `Append` exactly as one `Load` of it.
   - **Each fault was caught.** `render` reading past what had come failed three tests, and each piece copied a sample late failed three.
   - **The worklet's bundle grew past its 5 KiB budget,** to about 5.5 KiB. The budget is now 6 KiB.
4. The Player reads the stream, decodes it as it comes, and appends. The fallback stays for a browser without the decoder. Built in two parts.
   - **The engine, done 18 December 2026:** [`arriving-audio.ts`](../../packages/audio/src/arriving-audio.ts), and the track's side in [`local-track.ts`](../../packages/audio/src/local-track.ts).
     - **`streamable` decides from the file's head alone which tracks stream,** and says why the others do not. It takes a 16-bit FLAC whose STREAMINFO gives its length, and an MP3 whose notes give its trim. Its samples must be at the deck's own rate. The head now carries a FLAC's bit depth and length, and an MP3's trim as soon as its notes count its frames.
     - **`decodedPieces` decodes the frames with one `AudioDecoder` into pieces.** It trims each run to the track's own samples, and maps a FLAC's positive samples as `decodeAudioData` does.
     - **A track opened on `roomFor` its whole length takes each piece with `append`.** The page keeps its own copy, for the picture and the analysis, and the deck is sent only the piece. `arrived` says how much has come.
     - **A seek goes only as far as has come.** It lands at the edge of what has arrived, as a seek past today's opening does. A seek further on, which waits there for the audio, is left until the Player is wired and a listener can say whether it is wanted. Built on 19 December 2026: see "A seek past what has come" below.
     - **The proof is in [`decoders.spec.ts`](../../apps/playground/browser/decoders.spec.ts).** Each fixture arrives 997 bytes or 64 KiB at a time, and is cut, checked and decoded into pieces. Every sample of every fixture is `decodeAudioData`'s, at the same length. With the FLAC mapping off, the four FLAC cases failed. With the MP3 trim a sample late, the four MP3 cases failed.
   - **The wiring, done 18 December 2026,** in [`first-light.ts`](../../apps/playground/src/first-light.ts) and [`music-source.ts`](../../apps/playground/src/music-source.ts).
     - **One request, read as it comes.** `arriving` asks once for the whole file. A read that breaks, or ends short of the file's length, is asked for again up to three times: from the last byte that came on our own server, and from the start, with what came left out, on one without ranges.
     - **The Player decides from the head.** It holds the bytes until the head is known. If `streamable` takes the track and this browser's decoder accepts it (`isConfigSupported`), the deck is readied on its first second, and each piece is appended behind it. Otherwise it holds up to today's head of 1.5 MiB from the same request, and goes today's opening-then-whole path.
     - **An MP3's notes must count all of the file.** Where the notes give their byte count, and it disagrees with the file's length by more than 1% and 4 KiB, the track takes today's path. Two files joined end to end carry the first's notes, which would cut the track short.
     - **The proof is in [`ranged-start.spec.ts`](../../apps/playground/browser/ranged-start.spec.ts).** A long MP3 with honest notes, at the browser's own rate:
       - is ready on about one second, from one request, as long as its file says from the start;
       - on a good link, served by a real local server at the link's pace, is ready about 100 ms after it was asked for (101, 104 and 104 ms in three runs), against about 670 ms before;
       - sounds from what came when the read breaks, asks again three times from the last byte, and then says how much arrived.

       An MP3 with no notes goes today's way, still from one request. With streaming turned off, the three streaming cases failed.

     - **The good-link check's budget was still 1.5 s,** which today's path also met. Step 5 brought it down.
5. The gate's timed check comes down from 1.5 s, to a budget measured against the stand-in server. Done, 18 December 2026.
   - **The budget is 300 ms,** the good-link target above. The check in [`ranged-start.spec.ts`](../../apps/playground/browser/ranged-start.spec.ts) serves a long MP3 from a real local server at the good link's pace: 20 Mbit/s and 40 ms of round trip.
   - **Measured, five runs each:** a streamed start was ready 87 to 92 ms after it was asked for, and today's opening-then-whole path 769 to 806 ms. The budget leaves a streamed start three times its time on a busy machine, and fails the old path by more than twice over.
   - **It also asks that the track streamed.** Given a track that takes today's path, it failed there, before its time was read.
   - **The earlier note that the check's budget was still 1.5 s** is superseded.
6. The benchmark runs again, Navidrome too where Docker runs, and the numbers are written here beside the baseline. Done, 18 December 2026: see "Slice 4a, measured" below.

### Alternatives weighed for 4a

- **`decodeAudioData` on each piece:** a FLAC frame decodes alone, so a piece behind its STREAMINFO would decode exactly. An MP3 frame leans on the frames before it, and each piece's edge would have to be decoded twice and trimmed. Rejected: two ways to decode, where one decoder does both.
- **Decoding all of what has arrived, again and again:** exact, and simple, as the opening is today. Rejected: it decodes the start of a track again with every piece, and copies all of it to the deck each time.
- **An `<audio>` element fed by Media Source Extensions:** the browser would stream, decode and buffer. Rejected: the deck needs the samples. A hand on the record, the tempo and the analysis all read them, and a media element gives none.
- **A decoder of our own in WebAssembly:** full control, in every browser. Rejected for now: a new dependency, and the browser's own decoder is there in the browser the Player is built for.

### What would show it

- The comparison test passes for both formats.
- The benchmark shows no underruns on the good link. On the slow link, no underruns for the MP3, and none for the FLAC, whose bit rate the link can carry.
- The good-link start is within 300 ms, and the slow within 1.5 s, for our own server.

### What it costs to undo

4a keeps the deck's whole track and its present path for files in hand. Undoing it is removing the streaming path and its `Append` command. Nothing stored changes. 4b, holding only a few seconds, is the half that would be costly to undo, and it still waits.

## Slice 4a, measured, 18 December 2026

The baseline's benchmark, run again with slice 4a built: the same machine, tracks, links and build steps, seven runs of each case, the cache off, each run on a fresh page. This time Navidrome 0.65.0 was measured too, in Docker on the same machine. The bench tracks are at 44.1 kHz, the test browser's own rate, so every case took the streaming path.

| Sound after a press, p50 / p95 (ms) | Baseline, our own server | Our own server | Navidrome     | Target (ms) |
| ----------------------------------- | ------------------------ | -------------- | ------------- | ----------- |
| Good link, FLAC                     | 758 / 978                | 170 / 270      | 172 / 326     | 300         |
| Good link, MP3                      | 788 / 829                | 125 / 134      | 127 / 146     | 300         |
| Slow link, FLAC                     | 8,237 / 8,300            | 1,084 / 1,091  | 1,077 / 1,088 | 1,500       |
| Slow link, MP3                      | 8,312 / 8,806            | 559 / 561      | 558 / 559     | 1,500       |

| Silence in the first 30 s of play | Baseline, our own server | Our own server | Navidrome |
| --------------------------------- | ------------------------ | -------------- | --------- |
| Good link, FLAC                   | 4.4 s                    | none           | none      |
| Good link, MP3                    | none                     | none           | none      |
| Slow link, FLAC                   | 22.4 s                   | none           | none      |
| Slow link, MP3                    | 3.9 s                    | none           | none      |

What it shows:

- **Seven of eight cases meet their start target.** The slow link's start falls from about 8.3 s to about 1.1 s for the FLAC and 0.56 s for the MP3, and the good link's to between 125 and 172 ms at the median.
- **The one miss is Navidrome's FLAC over the good link:** 326 ms at p95, against 300. That p95 is its first run, which also starts the page's audio graph. Its median is 172 ms. Our own server's first FLAC run came in at 270 ms, under the target, so the first run's cold start is the margin both share. Starting the audio graph before a track is picked, as the stage 0 benchmark suggested, is the likely remedy, and waits until a measurement asks for it again.
- **No case starves.** None played silence in its first 30 s, where the baseline went silent in three of four, for up to 22 s. Slice 4a's other promise is met: the slow link carries the FLAC's bit rate, so the deck stays ahead of the needle once it plays.
- **The two servers are alike,** within a few milliseconds of each other in every case but the one above. With slice 4a, a server without byte ranges starts as soon as one with them.
- **Play itself is still about 1 ms,** before the device's own latency.

The targets for "a track heard again" and "no gap to the next" are not measured here. They belong to slices 2 and 3.

## A seek past what has come, 19 December 2026

- **A seek on a track still arriving goes where it was sent.** Before, it landed at the edge of what had come, so a listener who sought three quarters of the way into a track still on its way heard it from somewhere else. Now the needle goes to the place, waits there silent until the audio reaches it, and plays on from it.
- **The deck no longer clamps.** `seek` in [`local-track.ts`](../../packages/audio/src/local-track.ts) takes any place up to the track's length, which an arriving track knows from its file's head.
- **The platter tells a seek from a deck that ran out.** In [`platter.ts`](../../packages/audio/src/platter.ts), a `Seek` marks the needle as sought until it plays a sample.
  - **A sought needle** past what has arrived holds exactly where it was put, and its first sample once the audio comes is that one.
  - **A needle that ran off the edge** waits at the edge as before.
  - **Underruns:** the wait at a sought place is not counted as one; it is where the listener sent the deck. Once the needle has played on from there, running off the edge again counts as before.
- **A track that stops short ends.** Where the rest never comes, the track is as long as what came, and a needle waiting past that end ends there.
- **Tests:**
  - three in the platter: the wait, its count, and its end;
  - the deck's test now expects a seek past what has come to stay there;
  - in the Player, a track arrives at about ten times its playing speed. It is sought four fifths of the way in, about 6 s before that place arrives. It stays there, silent, then plays on from it, with no underrun marked. Three runs passed.
  - With the deck clamping again, or the platter forgetting a seek, the Player's test and a unit test failed.
  - The property test that plays an arriving track exactly as a whole one still passes: running off the edge is unchanged.
- **The Player says nothing while it waits.** The time shows the sought place, and the deck is silent. Whether a listener needs to be told it is waiting for the audio is left until one says so. Since 19 December 2026 the display says so: see "The waiting sign" below.

## The waiting sign, 19 December 2026

- **A deck sought past what has come now says it is waiting.** "WAIT" lights on the Player's display, as a fifth annunciator, and the display's label ends "waiting for the audio". It goes out as the audio reaches the place, not only once the whole track has come.
- **Nothing new crosses from the audio thread.** Only a seek puts the needle past the edge of what has come: a hand stops at the edge ("The scrub dial past what has come", below), and so does a starved motor. So the deck works it out on the page from what it already knows: its position against how much has come, while the track is not whole. `waiting()` in [`local-track.ts`](../../packages/audio/src/local-track.ts) says it; `waitingOn` in [`signal-path.ts`](../../apps/playground/src/signal-path.ts) shows it.
- **It fits.** In the widest state the display has, a 96 kHz, 24-bit file resampled after a device change, the row of five is 168 px wide in a display 196 px wide.
- **Tests:**
  - **In the deck:** it waits once sought past what has come, still waits as less than the place comes, and stops waiting once it does. Sought back within what has come, or on a whole track, it does not wait.
  - **The label,** lit and said.
  - **The Player's seek-ahead test now checks WAIT.** It is lit while the deck waits, and out once the deck plays, before the rest of the track has come. The link is slowed to bring the file in about 19 s, so that the place, at four fifths, plays well before the whole has come.
  - **Fault checks:** with the deck never waiting, waiting on a whole track, or never clearing, the deck's test failed. The Player's test failed with the first and the last; a whole track never puts the needle past what has come, so it cannot show the second.

## The scrub dial past what has come, 19 December 2026

- **A hand dragging the record past what had arrived was taken for a starved deck.** The needle waited at the edge, and every block it waited there counted as an underrun. The hand's target stayed where it had reached, so once the audio came, the record ran on to it, a jump the listener had not asked for at that moment.
- **The edge of what has arrived now stops a hand, as a track's end does.** In [`platter.ts`](../../packages/audio/src/platter.ts), a needle in a hand that reaches the edge:
  - stops there;
  - has its target brought back to the edge;
  - is not counted as an underrun.

  Let go, the motor spins the record up from there as the audio comes, as it does any held record.

- **A hand is not a seek.** A seek past what has come goes there and waits ("A seek past what has come", above). A hand stops at the edge, because dragging is heard as it goes, and a hand in silence past the edge would have nothing to hear.
- **Tests:**
  - **In the platter:** a hand moved 600 samples on, with 100 come, stops at 99 with its target at 99 and nothing counted; let go with the rest come, the record spins up from there and no further, still uncounted.
  - **In the Player:** a track arrives at about 1.4 times its playing speed. The scrub dial is turned 80 eighths of a turn, 18 s on, with about a second come. The time stays under 10 s with no underrun marked, and 15 s later, with well over 18 s come, the record has not run on.
  - **Fault checks:**
    - without the edge rule, both tests failed; the Player marked an underrun;
    - with the count cleared but the target kept, both failed; the Player's record ran on.

## 24-bit FLACs, 19 December 2026

- **A 24-bit FLAC now streams as a 16-bit one does.** Before, `streamable` refused it, and a hi-res track was fetched and decoded whole, a much slower start than a CD-rate one.
- **Its samples need no mapping.** In Chrome 159, `AudioDecoder` and `decodeAudioData` gave every sample of a 24-bit FLAC alike: each the whole number over 8388608, positive or negative. The 16-bit mapping applies to 16-bit FLACs only; applied to 24-bit ones, it would change their positive samples.
- **Only 16 and 24 bits are taken.** A FLAC of 20 or 32 bits a sample is still decoded whole, as nothing has been measured of it.
- **Evidence,** in [`decoders.spec.ts`](../../apps/playground/browser/decoders.spec.ts), on stereo tones with a little noise at 44.1 and 96 kHz:
  - frame by frame, and arriving in pieces of 997 and 65,536 bytes at the file's own rate, every sample is `decodeAudioData`'s;
  - resampled to another rate, the largest gap from Chrome's own resampler is -66.7 dB, and the root mean square -88.5 dB. These are wider than on the chain fixtures, because the tones are near full scale: a 16-bit copy of the same tones differed by as much;
  - in the Player, a 24-bit, 96 kHz FLAC from the library streams, and the display says "96 kHz, 24-bit, resampled".
- **A fault found on the way: no FLAC from the library could be decoded in the worker.** The worker's protocol described a FLAC's description block as a bare `instanceOf`, which Effect cannot send. The call failed as it was sent, and the Player waited at "Decoding" for ever. It had been so since decoding moved into the worker ([ADR 0034](0034-audio-work-off-the-page.md), step 2), unseen, because every library test streamed an MP3, which has no such block. The block now crosses as `Schema.Uint8Array`, a copy, and the Player's test streams a 16-bit FLAC and a 24-bit one from the library.
- **Fault checks:** each of these failed its test:
  - mapping 24-bit samples as 16-bit ones;
  - refusing 24 bits again;
  - the bare `instanceOf` put back.

## A track heard again, 19 December 2026

The first half of slice 2: the browser's own cache.

- **A track's id names no one file.** The decision above marks a track's audio "as it already marks a picture". But a picture's address is its content's hash, while a track's audio is asked for by the track's id. An id can take another file once its track is removed, and the route checks ask for that ("A removed id takes another file"). Marked as kept for good, the id's address would have a browser play its old file for a year.
- **So the address names the file.**
  - The Player asks for a track's audio with its file's hash, `/tracks/<id>/audio?media=sha256-…`. It has the hash already, from the track's summary ([ADR 0031](0031-a-track-on-any-source.md)).
  - The server answers it `private, max-age=31536000, immutable` when that is the track's file, and not found when it is not.
  - Asked by the id alone, it answers as before, with nothing to keep.
  - See `audio` in [`worker.ts`](../../infra/server/src/worker.ts) and in [`source-mleko.ts`](../../apps/playground/src/source-mleko.ts).
- **Either side can be deployed first.** A server from before ignores the hash and sends the audio as before, for nothing to keep. A Player from before names no hash, and the server answers it as before.
- **Measured.** The benchmark gained four cases of a track heard again.
  - Each plays the track once, whole, then picks it again on a fresh page seven times, timed as the other cases are.
  - They run on a Chrome profile of their own, with a cache on disk as a listener's Chrome has. Playwright's own contexts are private windows, whose cache in memory is no measure of a listener's.
  - Our own server only, with the same machine, links, tracks and build steps as "Slice 4a, measured".

| Sound after a press, p50 / p95 (ms) | First play, 18 December | Heard again | Target, heard again |
| ----------------------------------- | ----------------------- | ----------- | ------------------- |
| Good link, FLAC                     | 170 / 270               | 128 / 141   | 150                 |
| Good link, MP3                      | 125 / 134               | 111 / 126   | 150                 |
| Slow link, FLAC                     | 1,084 / 1,091           | 240 / 252   | 150                 |
| Slow link, MP3                      | 559 / 561               | 230 / 241   | 150                 |

What it shows:

- **Every replay's audio came from the browser's cache:** 28 of 28, the 32.7 MB FLAC as well as the MP3.
- **The good link meets the target, and the slow link misses it by one round trip.** On both links a replay is one round trip, then about 90 ms of the Player's own work. The round trip is the track's summary: a pick asks the server for it before the audio (`fetch` in [`library.ts`](../../apps/playground/src/library.ts)), and nothing keeps it. The slow link's 150 ms of latency is the whole budget.
- **"With no network" is not met.** The summary needs the network. So does a browser's leave to send a key: every request that carries one is preflighted first, and the server lets a browser keep that leave for an hour (`access-control-max-age: 3600`). These replays came within the hour. After it, even audio the browser has kept waits a round trip for the preflight. This is reasoned from the Fetch standard, not measured.
- **Tests:**
  - **The route checks, against the real Worker in workerd:**
    - asked by its file's hash, the audio and a part of it may be kept for good;
    - asked by the id alone, they may not;
    - a hash the track has not is not found;
    - a removed id given another file is not found by its first file's hash, and sends its new file by the new one.
  - **The Player's source:** the first read and the one that goes on from a break both name the file. A track whose server gave no hash is asked for by its id alone.
  - **In the Player (`ranged-start.spec.ts`):** over a slowed link, the long track is played once, then picked again on a fresh page. It comes whole in under 2 s, where the first time took over 5 s, and the server is asked for its audio once.
  - **Fault checks:**
    - with the server sending a file asked for by a hash the track has not, keeping audio asked for by the id alone, or keeping none, the route checks failed;
    - with the Player naming no file, or naming it without its `sha256-`, the source's test and the Player's test failed.
- **What is left of the target:** the round trip for the summary, which the list a track is picked from already held, and the second half of slice 2, the Player keeping tracks in the browser's storage, which "with no network" needs.

### A pick without a round trip, 19 December 2026

- **A pick takes the track the list already holds.** The library keeps the tracks its table shows, by id, as the source listed them: a search's pages, or an album opened. A pick takes its track from there, and asks the source only for one it did not list. A new search or album replaces what is kept, and a library connected again keeps nothing of the last one's. See `listed` in [`library.ts`](../../apps/playground/src/library.ts).
- **What it costs:** a track picked from the list is as the list said when it was read. It was so before, between a pick and its summary.
- **Measured** again, the same four cases on the same machine:

| Sound after a press, p50 / p95 (ms) | Heard again, with the summary asked | Heard again, from the list | Target |
| ----------------------------------- | ----------------------------------- | -------------------------- | ------ |
| Good link, FLAC                     | 128 / 141                           | 77 / 79                    | 150    |
| Good link, MP3                      | 111 / 126                           | 74 / 90                    | 150    |
| Slow link, FLAC                     | 240 / 252                           | 79 / 106                   | 150    |
| Slow link, MP3                      | 230 / 241                           | 74 / 91                    | 150    |

- **All four meet the target,** within the hour a browser keeps its leave to send a key. Every replay's audio came from the cache, 28 of 28.
- **Tests:** in the library, a song picked from a search or an album opened is not asked for again; one the last listing did not hold is; and after connecting again, nothing listed before is used. With a pick never taking the listed track, a new listing keeping the old, or a new connection keeping the old, the test failed.
- **Still to come:** "with no network", which slice 2's second half needs.

## Slice 2's second half, designed, 19 December 2026

Accepted on 19 December 2026, and built: see "Slice 2's second half, built" below. The first half left "a track heard again" short of one thing: with no network. The browser's cache needs the network for the browser's leave to send a key, once that leave is an hour old, and the browser may clear it whenever it likes. The listener can neither see nor clear what it holds.

**What "with no network" means here.** The Player is open, and the track was played before. A track picked from the list that is showing, or from a list of what is kept, plays with no request at all. Opening the Player itself with no network needs a service worker to hold the page. That is not part of this.

**The decision proposed:**

- **Where: the browser's Cache Storage** (`caches.open("mleko-tracks")`), one entry for each file, holding the file's bytes and its content type.
  - **A file is kept whole or not at all.** `cache.put` takes a response whose body is still coming, and keeps nothing if that body breaks. A track the listener left half way, or whose read failed, leaves nothing behind to be cleaned up.
  - **It is read as it is played.** What `cache.match` gives back is a response whose body streams. The deck reads it exactly as it reads the network, through `arriving` in [`music-source.ts`](../../apps/playground/src/music-source.ts), so decoding, seeking and the waiting sign need no change.
  - **It is the same in every browser** the Player runs in, and needs no service worker.
- **Under what name:**
  - **On our server:** the file's hash, as [ADR 0031](0031-a-track-on-any-source.md) names a recording. One file played from two of our servers is kept once.
  - **On Navidrome:** the source and the track's id, since it gives no hash. The kept file is taken for the track only while the file's size, as the list gives it, matches. OpenSubsonic gives a song's size, but the Player does not keep it yet, so it would have to.
  - The entry's address is a made-up one, `/kept/<name>`, never sent anywhere.
- **When:**
  - **Kept as it is played the first time:** the bytes `arriving` reads go to the deck and to the cache side by side. The second copy costs no request, and only memory while it is written.
  - **Looked for first, on every pick:** a pick finds the file there before it asks the source. Found, nothing is asked: no summary, since the list holds it, no preflight, and no audio.
- **How much, and who decides:**
  - **A size the listener sets, 2 GB at first,** shown with what is used beside the library: "Kept: 1.4 GB of 2 GB". The listener can clear it.
  - **Past it, the least lately played go first.** A small index in IndexedDB holds each kept file's name, size and when it was last played. Cache Storage keeps no such thing.
  - **The browser is asked to keep it** (`navigator.storage.persist()`) when the listener first keeps a track, so that it is not cleared under pressure without asking. What the browser allows is read from `navigator.storage.estimate()`, and the size set never goes past it.
- **Kept tracks and the browser's cache:** both stay. The browser's cache costs nothing and serves what the Player does not keep: covers, lists, and a track past the size set.

**Alternatives:**

- **The browser's HTTP cache alone,** as now. It works only while the browser keeps both the audio and its leave to send a key. The listener can neither see what it holds nor keep it.
- **The origin private file system (OPFS):** a file for each track, written as it comes. It suits files edited in place, which these are not. Half-written files would have to be found and cleared, and writing from the page, outside a worker, is not in every browser.
- **IndexedDB blobs:** a blob is stored whole, so a track must be gathered in memory first, or split into pieces and joined again to be played.
- **A service worker** answering the Player's own requests from Cache Storage. It would also let the Player open with no network. But it brings its own lifecycle and update path, and every request the Player makes would pass through it. It is worth its own decision when opening offline is asked for, and would reuse the same cache.

**How it would be shown:**

- **The benchmark:** a case of a track heard again with the network off, after the list is shown. It should sound within 150 ms, and make no request.
- **The Player's tests:**
  - played once, a track is kept whole;
  - one left half way is not kept;
  - picked again with the network off, it plays;
  - past the size set, the least lately played goes;
  - cleared, nothing is kept.
- **Fault checks:** a kept file the source has since replaced, and a kept file cut short, are never played.

**Open questions for review:**

- 2 GB as the first size: about 200 MP3s or 60 FLACs.
- Whether tracks from Navidrome should be kept at all, given they are named by id alone.
- Whether a list of kept tracks, to pick from with no network, is needed now, or once the Player can open with no network.

## Slice 2's second half, built, 19 December 2026

- **Built as designed,** in [`kept-tracks.ts`](../../apps/playground/src/kept-tracks.ts), with these differences:
  - **The index is in local storage, not IndexedDB.** It is a few hundred entries at most, read and written whole. It is counted again from Cache Storage itself whenever the panel counts, so it follows what the cache holds.
  - **Each file's length is kept in a header of its own** on the kept response, and a kept file is taken only while that length matches the size the source gives. Both sources give one now: our server's summary always did, and a Navidrome song's `size` is carried on the track.
  - **The panel counts what is kept** when it opens and after a pick, since a track is kept only once all of it has come.
- **In the library panel:** "Kept: 3 tracks, 41 MB of 2 GB", a SIZE key that steps through 1, 2, 5 and 10 GB, and a CLEAR key. A smaller size lets the least lately played go at once.
- **Measured** again, the replay cases with the kept files, and a case with no network at all:

| Sound after a press, p50 / p95 (ms) | Heard again, from the list | Heard again, kept | Target |
| ----------------------------------- | -------------------------- | ----------------- | ------ |
| Good link, FLAC                     | 77 / 79                    | 61 / 84           | 150    |
| Good link, MP3                      | 74 / 90                    | 58 / 61           | 150    |
| Slow link, FLAC                     | 79 / 106                   | 68 / 72           | 150    |
| Slow link, MP3                      | 74 / 91                    | 48 / 58           | 150    |
| No network, FLAC                    | could not play             | 63 / 67           | 150    |
| No network, MP3                     | could not play             | 55 / 57           | 150    |

- **The target is met in full,** "with no network" included: no replay asked for its audio, on any link.
- **Tests:**
  - **In the Player (`ranged-start.spec.ts`):**
    - a track played whole is kept, and the panel says so;
    - picked again with the network off, and the browser's own cache off, it plays, and the server is asked for it once in all;
    - SIZE steps the size, and CLEAR lets it all go;
    - a track left before all of it came, and one whose rest never came, keep nothing.
  - **Unit tests:** what a file is kept under, and which kept files go first.
  - **Fault checks:** with nothing ever kept, nothing ever found, a file cut short kept, or CLEAR letting nothing go, a Player test failed.
- **Not shown:** a kept file the source has since replaced. A kept file of another length than the source now gives is let go, but no test replaces a file under a track. Nor is a browser that refuses to keep, or keeps less than the size set.
- **Still to come:** opening the Player itself with no network, which needs a service worker.
- **Checked live, 20 December 2026:** two MP3s from the deployed server were kept on first play. Picked again, each was ready in 78 and 72 ms, and no audio was asked of the server. The panel's Kept line lagged a pick behind: it counted when a track began to come, before its file was saved. It now counts once every track being saved has settled, and the Player test watches the line with the panel open, with no reopening.

## Slice 3, play on, designed, 20 December 2026

Accepted as written, 20 December 2026. The open questions below are settled as proposed: every list a track is picked from becomes the queue, PREV keeps its three seconds, and shuffle, repeat, editing the queue and a lasting queue stay out of this slice. It is for the one target no slice has touched: **no gap to the next**, "no more silence than the files hold", from one track's last sample to the next one's first.

### Where the Player stands

- **There is no next.** A pick loads one track onto the deck. When the needle reaches its end, the platter worklet reports `Ended`, and the Player pauses and says "Finished … · Play to replay". Measured against the target, the gap is the rest of the listener's evening.
- **Each pick is a load of its own.** It is fetched, decoded into a new platter buffer, and given a new generation, which the time display, the grid, the analysis and the cover all follow.
- **An MP3 is already trimmed.** On the streaming path, an MP3's first frame is read for the encoder's notes: its delay and padding. Only the samples the encoder was given reach the deck. A track decoded whole, by `decodeAudioData`, is trimmed as Chrome trims it, which is not yet measured.
- **Every track reaches the deck at the device's rate** ([ADR 0033](0033-audio-at-the-devices-rate.md)). So two tracks in a row always have the same rate on the deck, whatever their files say.

### What is proposed

1. **The queue is the list the track was picked from,** from the picked track on: an album, which opens whole, an artist's albums, or the found tracks, as far as their pages have been loaded.
   - A new pick from any list replaces it.
   - It is held in the Player's model as the tracks the list gave ([`listed`](../../apps/playground/src/library.ts)), so moving to the next needs no round trip for its summary, as a pick needs none since #59.
   - It is not kept across a reload. A queue that lasts is what a listener did, and belongs with the listener's log ([ADR 0015](0015-listener-log.md)), which is deferred.
2. **Two keys on the Player's transport, NEXT and PREV,** from effect-knobs (`PushButton`, shape `Key`), and a line on the deck's display naming the next track.
   - NEXT moves to the next track at once.
   - PREV goes back to the start of the track playing, or to the track before when pressed in its first three seconds, as streaming services do.
3. **The next track is made ready before it is needed.** With 30 seconds of the current track left, the next is fetched as a pick fetches it: from what is kept first, otherwise from its source, kept as it is read. It is decoded as it arrives, as slice 4a decodes any track, but into a second slot on the platter and not onto the deck. Its tags, cover and analysis are prepared beside it, off the deck's display.
4. **The join is made in the platter worklet,** on the sample.
   - A new command, `Queue`, opens the second slot, and `Append` gains which slot a piece is for.
   - When the needle reaches the current track's last sample within a render block, the rest of that block is filled from the next track's first. The platter reports `Turned`, with the needle's new place and the context time, in place of `Ended`.
   - The page then moves its generation, display, grid, analysis and cover to the next track, as a load does, but without stopping the deck or opening a new buffer.
   - One node, one clock, one render block: no gap and no overlap, by construction.
5. **A next track not ready in time** is said, and counted.
   - If the next track's opening has not been decoded when the current one ends, the deck stops at the end, the WAIT sign is lit, and the next track starts once its opening is in.
   - The deck's underrun count does not see this, since the needle is not moving. So the benchmark measures the gap from `Ended` to the next track's first sound itself.
6. **What a turn does not change.** The tempo, the level and the filter carry over, as they would on a record deck. A seek or scrub stays within the track playing: only NEXT and PREV cross a join.

### How it is built, in order

Each step is measured before the next is begun.

1. **3a, the queue and its keys.** At an end, the next track is picked as the listener would pick it. The gap is then a pick's own: its fetch and its start.
2. **3b, ready before it is needed.** The next track is fetched and decoded at 30 seconds left, and loaded at the end. The gap is then a load: the time to swap buffers and start the deck again.
3. **3c, the join.** The worklet's second slot, and `Turned`. The gap is then nothing the files do not hold.

### What would show it

- **The join, unit-tested in `platter.test.ts`.** Two buffers that are one ramp cut in two, at every place in a render block. The output is the ramp, sample for sample, with no repeat and no zero. A `Turned` report comes in the block where the join falls.
- **In the Player (`ranged-start.spec.ts`).** A stand-in server serves an album of two tracks that are one tone cut in two at a sample: as FLAC, and as MP3 with an encoder's notes.
  - Played from the album, the second follows the first.
  - The deck never underruns across the join.
  - The output never reads silent across it.
  - The server is asked for the second track once, 30 seconds before the join.
  - With the second track kept, it is asked for nothing.
- **A track decoded whole,** as an MP3 at another rate than the device's is, across the same join. This shows whether Chrome trims it. If it does not, it is trimmed by the encoder's notes, as the streaming path is.
- **In the benchmark,** a new case, "the next, played on", on both links, from our server and Navidrome. It measures the silence from the first track's last sample to the second's first, for each step: 3a, 3b and 3c.
- **Fault checks,** for each step: a queue that skips one, a join a block late, a turn that leaves the old cover, a next track asked for twice.

### What it costs

- **Two tracks held whole near a join.** The platter opens a track's whole length when it starts. With the next track preparing, a 7-minute track at 48 kHz is about 160 MB a slot, so about 320 MB at a join. An hour's mix is about 1.4 GB a slot, already held for one today.
  - This is the kind of measured reason slice 4's second half waits for, holding only seconds ahead of the needle.
  - The benchmark adds a long track across a join, and reports the page's memory at the join.
- **The worklet's protocol grows by one command and one report,** both covered by its schema. A deck with no queue behaves as it does today.
- **To undo:** 3c is one worklet change behind one command. Without it, 3b's swap still plays on, with the small gap it measures.

### Alternatives weighed

- **Two platters, the second started on a scheduled time.** The DJ desk already has two decks. But a message reaches the audio thread at a block's edge, so a start can be up to a block late: about 2.7 ms of silence or overlap at 48 kHz. That is a gap the files do not hold. It would also run a second node all the time for the Player.
- **One buffer, the next track appended to the current one.** This has no gap, but one track's time, grid, seek and analysis would run on into another's. A kept track would no longer be one file.
- **An audio element with Media Source Extensions,** whose append windows can join tracks with no gap. But the Player's deck is the platter: its tempo, nudge, scratch and analysis would all have to be built again around an element. This is the larger change for the same result.
- **A crossfade.** That is the DJ desk's work, and it makes the silence the files do hold disappear. For an album played on, a gap the artist put there is meant to be heard.

### Open questions for the review

1. **Which lists become the queue:** every list a track is picked from, or only an album and an artist's albums? Found tracks are a search, and playing on through them may not be what a listener expects.
2. **PREV's three seconds:** the streaming services' rule, or always back a track?
3. **Not in this slice:** shuffle, repeat, editing the queue, and a queue that lasts across a reload. Each is a later step of its own, the last with the listener's log.

## Slice 3a, the queue and its keys, built, 20 December 2026

- **Built as designed:**
  - **The queue:** a track picked from a list makes that list the queue, in the order the table shows it.
  - **At an end:** the deck's `Ended` asks for the next track as a pick would, and plays it once it is ready. The last track stops where it ends, as before.
  - **The keys:** NEXT and PREV stand at either end of the Player's transport keys. Their icons, `next` and `previous`, were added to effect-knobs first.
  - **On phones narrower than 380 px,** six keys a finger can press (44 px) do not fit on one line. Step, which moves the picture by a frame, gives way there, and the keys close up. The phone layout tests check every key left is wholly on the first screen and big enough to press.
  - **The display:** "Next: Title · Artist" follows the artist on the deck.
  - **What lets the queue go:** a file of the listener's own, or connecting again.
- **One addition:** the library holds the queued tracks' summaries itself (`QueueTracks`). So the next track needs no round trip even after the listener has searched for something else.
- **One thing found:** PREV to a track played whole brings back its kept copy, with no ask of the server. Slice 2's second half and this slice meet here, as the design meant them to.
- **Measured.**
  - **The new benchmark case, "the next, played on":** our own server on this machine, seven runs a link. The first listed bench track plays to its last two seconds, and the gap is timed from its end to the next one sounding. Nothing is kept between runs.

    | Gap to the next, p50 / p95 (ms) | 3a        | Target                      |
    | ------------------------------- | --------- | --------------------------- |
    | Good link                       | 83 / 86   | no more than the files hold |
    | Slow link                       | 451 / 458 | no more than the files hold |

  - **No run underran.**
  - **The gap is a pick's own,** fetch and start, as 3a expected. 3b and 3c are what close it.
  - **In the Player's test against a stand-in** on this machine, with three short WAV tracks, the gap was 16 to 20 ms.
- **Tests (`play-on.spec.ts`):**
  - **Playing on:** three tracks play on in order, each asked for once, the display naming the next, and the last stops with "Finished".
  - **NEXT:** moves on while playing, and plays. Past the last, it does nothing.
  - **PREV:** past a track's first three seconds, it goes back to its start; within them, to the track before.
  - **A file of the listener's own** lets the queue go.
- **Fault checks:** a Player test failed for each of these faults: no play on at an end, a queue that skips one, NEXT that does not play on, PREV that always goes back, and a file of the listener's own that keeps the queue.
- **Not shown:**
  - Navidrome's gap, since Docker was not running.
  - The live server's gap.
  - An album opened from the albums view, since the tests pick from found tracks. Both views go through the same order, `shownLines`.

## Slice 3b, the next read ahead, built, 20 December 2026

- **Built differently from the design, for a measured reason.**
  - **When:** the design read the next track ahead with 30 seconds of the current one left. But over the slow link, the 4-minute bench FLAC took about two and a half minutes to arrive. Thirty seconds is too late for a whole file, and a track that has not come whole cannot be kept.
  - **So it is read ahead as soon as the track on the deck has come whole, or stopped coming,** and never beside it on the link.
  - **Where:** it goes into the kept tracks (slice 2's second half). At the end, the next is picked as 3a picks it, and plays from there, with no network.
  - **Decoding ahead moves to 3c,** which needs the platter's second slot anyway.
- **How:**
  - `ReadAhead` waits for the current track's bytes to end. It then reads the next track whole through `kept.keep`, unless it is kept already (`kept.holds`) or would not be kept at all (`kept.keeps`): with no name, no length, or more than the size set.
  - A read that fails is let go, and the track is asked for again when its turn comes.
- **Measured:** the benchmark's "the next, played on", our own server on this machine, seven runs a link, no underruns. The run waits for the read-ahead before the end.

  | Gap to the next, p50 / p95 (ms) | 3a        | 3b      | Target                      |
  | ------------------------------- | --------- | ------- | --------------------------- |
  | Good link                       | 83 / 86   | 32 / 36 | no more than the files hold |
  | Slow link                       | 451 / 458 | 32 / 34 | no more than the files hold |
  - **The slow link no longer shows,** since nothing at the end waits on the network.
  - **What is left** is the load: decoding the kept file and starting the deck again. 3c removes it.

- **Tests (`play-on.spec.ts`):**
  - Once the first track has come, the second is kept beside it, unplayed, and each is asked for once.
  - With the server then shut, the second plays on.
- **Fault checks:** a Player test failed for each of these faults: never reading ahead, reading a kept track again, and reading ahead but keeping nothing.
- **Not shown:**
  - A read-ahead cut short by the listener's own pick. `ReadAhead` runs in switch mode, and a broken read keeps nothing.
  - That a read-ahead never shares the link with the track on the deck: the stand-in sends each file at once.
  - Tracks that are not kept, such as a Navidrome song with no size, or one larger than the size set. These are read when their turn comes, as in 3a.

## Slice 3c, the join on the sample, built, 20 December 2026

- **What it does:** the deck's worklet holds a second slot, and the next track is decoded into it ahead of time. Where the track playing runs off its end, the queued track starts on the very next sample, in the same 128-sample block. The deck never stops. The page then shows the queued track as the deck's: its name, tags, cover, signal path, and its beat and waveform once they are found again.
- **How, in the worklet** (`platter-processor.ts`, `platter.ts`):
  - `Queue { length }` opens the slot, and `Append { next: true }` fills it. `Queue` with no length empties it.
  - `render` gives the index where the motor first ran off the end. Where the slot holds enough to fill the rest of the block, the processor swaps it in, starts the platter again from 0 with its motor, tempo and bend (`turned`), clears the beat grid and renders the rest of the block from it.
  - It reports `Turned` in place of `Ended`. Where the slot has not come far enough, the track ends as before, and none of the queued one plays.
- **How, on the page:**
  - Once `ReadAhead` has the next track kept whole, the library hands its bytes to `queueOwnNext`. That decodes them and queues them on deck A's track (`track.queue`).
  - `Turned` moves the track's source to the queued one. The page moves its name, tags and path, starts the analysis of the new track, and moves the queue on one (`TrackTurned`).
  - A new load on the deck lets a queued track go with the old one.
- **Built differently from the design:**
  - The next is decoded once it is kept, not at a fixed time before the end, as 3b already reads it then.
  - The page waits for the keep's save to settle before looking for the kept copy (`kept.saved`). Without that, the copy was not yet in the cache and nothing was queued.
  - Only deck A in the Player queues: the DJ desk chooses its next track itself.
- **Measured:** the benchmark's "the next, played on", our own server on this machine, seven runs a link.

  | Link | 3a gap, p50 / p95 (ms) | 3b gap, p50 / p95 (ms) | 3c                           |
  | ---- | ---------------------- | ---------------------- | ---------------------------- |
  | Good | 83 / 86                | 32 / 36                | turned on the sample, 7 of 7 |
  | Slow | 451 / 458              | 32 / 34                | turned on the sample, 7 of 7 |

  There were no underruns. Stage 3's target, no more gap than the files hold, is met.

- **Tests:**
  - `platter-worklet.test.ts`:
    - the join is exact wherever in a block the end falls, at each of the 128 places;
    - a queued track that has not come far enough is not played;
    - an emptied slot plays nothing.
  - `play-on.spec.ts`:
    - three tracks play on with one start, two turns and one end;
    - the read-ahead track turns over with no second start.
- **Fault checks:** a test failed for each of these faults:
  - joining a sample late;
  - turning before the queued track has come;
  - never queueing;
  - the queue not moving on a turn;
  - looking for the kept copy before its save has settled.
- **Costs:**
  - The queued track is held decoded twice, as a whole load is: once on the page for its analysis, and once in the worklet. A 5-minute stereo track at 48 kHz holds about 230 MB until it plays.
  - The worklet's bundle passes 6 KiB.
- **Not shown:**
  - That a track cut in two joins without a click in each format: shown since, by `split-join.spec.ts`, on a 440 Hz tone cut at a sample on no MP3 frame's edge.
    - **FLAC** joins cleanly. Each half has all of its samples, and the step at the cut is no larger than any in the tone.
    - **MP3** joins at the right sample. The browser trims LAME's delay and padding exactly, with no silence and no slip. But the encoding is worst at a file's edges: the last and first few dozen samples are off the tone by about 100 times its error in the middle. At the cut that is a step about 4 times the tone's steepest, which may be heard as a faint click on a pure tone, though less so in music.
    - It is the encoding's, not the decoder's or the deck's. Blending a few milliseconds across the join would hide it, at the cost of changing samples the deck now plays exactly. It is left as it is until a listener hears it in music.
  - Tracks that are not kept are not queued, and are loaded when their turn comes, as in 3b.
  - The listener's own NEXT or PREV, or a new pick, while a track is queued. The load that follows lets the queued track go, but no test checks that the old one never turns.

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
- Nothing here is promised for Navidrome beyond what its API allows. It gives no byte ranges a page can read, so today a Navidrome track starts only once all of it has arrived. Slice 4a changes that: it reads the one request as it comes, and needs no ranges to start early. A broken read from Navidrome starts again from the beginning.

## What would show it

Slice 1's numbers for both servers on both links, written into this record; then each later slice's numbers against the same benchmark, beside the targets.

## To be reviewed when

The first measurements are in, a target is met or found unreachable without slice 4, or the DJ desk's real-time ADR is written.
