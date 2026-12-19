# Latency benchmark

Stage 0's baseline (MLEKO-HANDOFF): how long the Player takes from being given a track
to having it ready, and from Play to sound. Later stages have to beat these numbers.

## How it measures

The Player marks milestones on the page's own timeline (`src/milestones.ts`):

| Mark                                | Where                                                         |
| ----------------------------------- | ------------------------------------------------------------- |
| `library asked` → `library fetched` | getSong, then the whole file and its cover (`src/library.ts`) |
| `load started` → `decode started`   | the file check, AudioContext and worklet, tags, reading bytes |
| `decode started` → `decoded`        | `decodeAudioData` on the opening, or on the whole file        |
| `decoded` → `ready`                 | installing the track on the deck                              |
| `ready` → `extended`                | behind the playing deck: the whole file decoded and joined    |
| `extended` → `analysed`             | behind the playing deck: tempo, beat grid and waveform        |
| `play asked` → `sounding`           | Play to the track starting, plus the context's output latency |

`browser/latency.spec.ts` reads them back. Each case runs seven times on one page. "first"
is the first run, with a cold AudioContext and worklet. With seven runs, p95 is the slowest.

```sh
./apps/playground/bench/up.sh          # four-minute tracks, Navidrome on 127.0.0.1:4534
bun run build                          # measure the production build, then serve it
MLEKO_BENCH=1 MLEKO_URL=http://localhost:<port> \
  bunx playwright test --config apps/playground/playwright.config.ts latency
docker compose -f apps/playground/bench/compose.yaml down
```

Results go to `bench/results/latency.json`, which is not committed.

## Listening over a network

`browser/listening.spec.ts` measures ADR 0032's targets
([listening like a streaming service](../../../docs/adr/0032-listening-like-a-streaming-service.md)):
a track picked in the library to the deck ready, and Play to sound, over a good link
(20 Mbit/s, 40 ms) and a slow one (1.6 Mbit/s, 150 ms), which Chrome imitates. The cache
is off and each run starts on a fresh page. The first run of each case plays on for 30 s
and counts the blocks the deck had nothing to play: its underruns.

The cases of a track heard again play the track once, whole, on a Chrome profile of their
own with a cache on disk, then pick it again on a fresh page seven times. They say how
many of the answers for its audio came from the cache.

It asks our own server, which `own-up.sh` starts on this machine on a stage of its own,
`bench`, with an owner key made for it in `bench/.own/`, and fills with the two tracks.
It asks Navidrome too where `MLEKO_BENCH_NAVIDROME=1` says `up.sh` has started it.

```sh
./apps/playground/bench/own-up.sh        # our own server, at the address it prints
bun run build
MLEKO_BENCH=1 bunx playwright test --config apps/playground/playwright.config.ts listening
./apps/playground/bench/own-down.sh
```

Results go to `bench/results/listening.json`. The baseline is written into ADR 0032.

The tracks are four minutes of pink noise, different on each side, over a 120 BPM pulse:
a 32.7 MB FLAC and a 9.6 MB 320 kbps MP3, the size of real songs.

## Baseline, 2026-12-07

Apple M4 Pro, macOS 26.6.2, Chrome 158.0.8127.108 through Playwright 1.65.0, production
build. Navidrome 0.65.0 on the same machine, so "remote" has no real network in it.
Milliseconds.

| Case           | fetch | read | decode | analyse | install | **total p50** | **total p95** |
| -------------- | ----- | ---- | ------ | ------- | ------- | ------------- | ------------- |
| Local FLAC     | —     | 25   | 307    | 115     | 16      | **457**       | **734**       |
| Local MP3      | —     | 12   | 327    | 115     | 16      | **467**       | **486**       |
| Navidrome FLAC | 236   | 10   | 296    | 116     | 14      | **677**       | **741**       |
| Navidrome MP3  | 90    | 3    | 324    | 109     | 14      | **544**       | **575**       |

Step columns are p50s. The local FLAC's p95 is its first run: 246 ms of that went on
starting the AudioContext and loading the platter worklet.

Play to sounding, with a track already loaded: about 1 ms to start, plus the context's
output latency of 16 ms and base latency of 5.8 ms, so about **23 ms**.

## Progressive playback, 2026-12-08

The same machine, tracks and build steps. A long MP3 or FLAC is readied on its opening:
its first mebibyte of audio, decoded alone (`packages/audio/src/opening.ts`). The browser
decodes those bytes to the very samples the whole file gives there, all but the last
fraction of a millisecond, which the Player cuts off with a tenth of a second to spare.
The whole file decodes behind the playing deck and replaces the opening without a seam.
Analysis follows it.

| Case           | fetch | read | decode | install | **total p50** | **total p95** | rest | analysed |
| -------------- | ----- | ---- | ------ | ------- | ------------- | ------------- | ---- | -------- |
| Local FLAC     | —     | 24   | 10     | 3       | **37**        | **267**       | 309  | 418      |
| Local MP3      | —     | 13   | 35     | 4       | **51**        | **76**        | 333  | 443      |
| Navidrome FLAC | 230   | 10   | 10     | 4       | **256**       | **274**       | 286  | 394      |
| Navidrome MP3  | 92    | 4    | 36     | 4       | **136**       | **163**       | 342  | 452      |

"rest" and "analysed" are from `ready`, while the track can already play. The local
FLAC's p95 is again its first run, which starts the audio graph.

## Against the handoff's targets

As of 2026-12-08, with progressive playback:

| Target                         | Now                                                                    | Verdict                            |
| ------------------------------ | ---------------------------------------------------------------------- | ---------------------------------- |
| Warm play p95 < 50 ms          | ~23 ms Play; a picked file ready in 37–51 ms p50, 76–267 ms p95        | Met for Play; p50 met, p95 not yet |
| Cold remote start p95 < 250 ms | 163 ms MP3, 274 ms FLAC over localhost, the FLAC's download most of it | Met for MP3; FLAC just over        |

At the stage 0 baseline:

| Target                         | Now                                                            | Verdict                                   |
| ------------------------------ | -------------------------------------------------------------- | ----------------------------------------- |
| Warm play p95 < 50 ms          | ~23 ms once a track is on the deck; 486–734 ms from picking it | Met for Play; missed by 10–15× for a pick |
| Cold remote start p95 < 250 ms | 575–741 ms over localhost, before any real network             | Missed by about 3×                        |

## What the baseline showed

- **Decoding the whole file is the biggest cost**: about 300 ms for four minutes, whatever
  the codec. Progressive decode of the first seconds would take this off the start.
- **Analysis waits in front of playback**: about 115 ms for tempo, grid and waveform. It
  could run after the track is ready, or on the decoded chunks as they arrive.
- **The download is whole-file**: 236 ms for 32.7 MB even over localhost. On a 100 Mbit/s
  link the same FLAC would take about 2.6 s, and every second of it would be in front of
  playback. Ranged fetch of the opening, which needs a server exposing `Content-Range`
  (stage 2) or a same-origin proxy, removes it.
- **The first load starts the audio graph**: about 230 ms of AudioContext and worklet. It
  could be started when the page is first touched rather than when a track arrives.
- Once a track is on the deck, Play is already well inside the target.
