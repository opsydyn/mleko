# Second Nature · ACID PAL 3.58

Start with **Develop A-B.mp3**. The first bar is the player's original phrase on the square voice. Listen for the slide up and the accented descent. In each pair, A brings the same phrase back on Astra's saw. B keeps its opening and develops the rest. The final bar of each excerpt lets you hear how the next phrase lands.

| Variation | A · literal | B · developed | Listen for |
| --- | ---: | ---: | --- |
| Echo | 0:01.94 | 0:05.57 | Two short answers in the spaces on steps 7 and 12. |
| Glide | 0:09.20 | 0:12.83 | An accented step 12 carries through 13 and slides down an octave into 14. |
| Octave | 0:16.46 | 0:20.09 | The ending jumps up a register on steps 5, 8, 9 and 14. |

The seven WAV excerpts measure −23 LUFS within 0.01 LU before MP3 encoding. Each uses a single gain adjustment and a 2 ms taper at both ends. The reel leaves 250 ms of silence between excerpts. The studio preserves the recorded dynamics.

## Audition a pair

Open **Chain-3.58.html** locally in a current browser. Use **Open** to load **Echo.history.json**, **Glide.history.json** or **Octave.history.json**. In each file, V1 is the backing song. V2 and V3 are the same two bars from the literal and developed performances respectively.

1. Press **Play A/B** in Moments. The studio prepares both performances, including everything leading up to the selected bars. Later passages can take a few seconds to prepare.
2. Press **Hear B** or **B** to hear the variation. Press **A** to return to the original. Both loops run together through an 8 ms switch fade. Use **Esc** to return to the session.
3. To choose another passage, cycle the B button while stopped. A cycles through compatible favourites and the backing score. From **History → Versions**, select a favourite, press **Set A**, select the other favourite and press **A/B Moments**.

## Capture your own

Start a fresh studio with **Rec → Live Evolve → Direct → Memory → Develop**. Choose **Space** if you want the answers to leave more room. Arm **Keys** or one MIDI input. Keys works without a hardware device.

For a quick test, play **Shift+S**, **G**, **F** in bar 3 on steps 3, 7 and 11. In bar 5, play **A**, **Shift+F**, **D** at those positions. Release each note. The second statement moves down two semitones and changes the accent. Look for **MOTIF · BAR 03** and **HEARD ×2**. Leave the next phrase entrance clear.

In this example Astra can play the original at bar 9. Press **Keep Bar** while that bar is displayed. Wait for **Echo** and press **Keep Bar** again. Stop after that bar ends. The second return in the keyboard check landed in bar 25. Your own playing can change the timing.

- **Keep Bar** queues up to 16 different bars during Rec or Replay. Stop saves each complete marked bar as its own version. A partial final bar is skipped. The take stays available if saving the marks fails.
- **Keep In–Out** saves a whole run of complete bars from a stopped take. Use the bar chain and In/Out points to choose the passage. Replay markers use the recorded mix. Temporary monitor changes require recording to become part of the take.
- **Save History** under History keeps the versions together. Save Take exports just the active performance. Marking a passage leaves the current song and any pending proposals in place. **Restore** on a favourite creates a new current version with the recording and range selected.
- With one favourite, A plays its backing score. Comparing two recordings requires equal bar counts, tempo and sample rate. At 48 kHz, a pair can hold about 175 seconds per side. A portable history can hold 64 MiB. Open histories containing favourites in 3.58 or later.

## How the jam develops

The local Rust conductor for Astra 6.3 follows the note events you play. It remembers up to 16 figures within the armed session. Repeat a figure of at least three attacks on two or more pitches at the same sixteenth positions. A single transposition is fine. A return can happen at a clear phrase opening at least four bars after the most recent statement and eight bars after the previous return. Fresh calls, held notes, pickups, fills, breakdowns, reserved answers, unsafe slides and a full pattern bank can prevent a return. Only a played return advances that figure's cycle.

Each figure starts with a literal quote. Echo, Glide and Octave follow, then the original returns. Timing, gate, accents and register reflect the active personality. Each variation starts from the first human statement. Astra's replies never add votes. Turn Develop off before arming to get literal returns only. **Forget** clears both kinds of musical memory while leaving the input route armed. Disconnecting or ending the performance also clears memory. Saved versions preserve the music, both voices and the mixer moves.

## The full performance

**Second Nature.mp3** is a 72-bar scripted performance of the original AP-001 material from *The Harmonica* at 142 BPM and 52% swing. The player introduces the figure in bar 2, transposes it in bar 4 and changes the articulation in bar 5. Both runs use Hypnotic → Psychedelic → Peak Time, Space, 47 human calls, 506 MIDI messages, 5,760 control updates and 2,315 mixer changes. Only the performed rows at 25, 41 and 49 differ. Earlier notes can still affect the following filter and envelope state.

| Full track | Bar | Return |
| ---: | ---: | --- |
| 0:13.52 | 9 | Literal |
| 0:40.56 | 25 | Echo |
| 1:07.61 | 41 | Glide |
| 1:21.13 | 49 | Octave |
| 1:48.17 | 65 | Literal |

**Second-Nature.wav** and **Literal.wav** are 24-bit mono at 48 kHz with the same −3 dB trim. The developed performance measured −26.70 LUFS and −3.38 dBTP. The literal one measured −26.85 LUFS and −3.49 dBTP. Use the corresponding take files with **Open → Replay** for the full studio performance.

## Reproduce

Use Source/acid-pal, the pinned Rust toolchain, wasm32-unknown-unknown, Node 24 with player dependencies installed, Python, FFmpeg and Playwright with Chromium. Start with a new render directory.

```sh
cargo build --release --locked --features arrangement --bin acid-pal --example second_nature
target/release/examples/second_nature /tmp/acid-358
python3 tools/second-nature.py /tmp/acid-358
cargo test --release --locked --features arrangement --lib --bin acid-pal --test allocations --test arrangement --test mcp --test history --test song_review --test punch
cargo clippy --locked --features arrangement --all-targets -- -D warnings
cargo clippy --locked --features session --lib -- -D warnings
cargo fmt --all -- --check
cd player
export ACID_PAL_DEVELOP=/tmp/acid-358
export ACID_PAL_DIST=/tmp/acid-358-studio
npm run chain
node moment-demo.mjs
node --test midi-input-test.mjs personality-test.mjs scene-merge-test.mjs history-test.mjs chain-test.mjs
node stress-worklet.mjs --space --develop
ACID_PAL_GALLERY_CHECK=1 python3 check_song_history.py
ACID_PAL_FAVOURITES_CHECK=1 python3 check_song_history.py
ACID_PAL_DEVELOP_CHECK=1 python3 check_song_history.py
```

The release tests also set the optional fixture paths for previous performances. The demo generator uses a fresh project ID for each history export. Compare the embedded takes for musical reproducibility. See ADR 0075 for the version and audio rules.

## Verification and timing

163 Rust release tests and 68 Node tests passed. Checks include every sixteenth attack grid with at least three attacks across the four personalities, allocation-free live processing, variation priority and reproducible replay. The tests also cover invalid ranges, stale operations, mixed retries, failed-batch rollback, shared session references, restoration of the correct source marker, unchanged pending plans and portable import/export. Formatting, TypeScript and strict Clippy passed.

Both performances replayed exactly at 512 frames. WebAssembly reproduced the take bytes and all 5,841,127 samples of each native 24-bit print in blocks up to 509 frames. Three independent renders agreed across all 18 files. All 18 files of the preceding Long Memory demo also reproduced byte for byte.

Muted Chromium on Linux opened the three demo histories, played each pair, switched via A and B, stopped with Escape and exported identical bytes. Glide used Set A and A/B Moments in History. The other pairs used the Moments strip. The stopped-take test marked bars 9 and 25, switched sides, cycled alternatives and reopened the history in a fresh browser. The deck fit at 390, 780, 940 and 1180 pixels. The audio test compared the interior of the saved passage to full float replay, excluding the 96-frame edge tapers.

The isolated Node worklet used Direct, Space, Memory and Develop with two voices and repeated control bursts on a simulated continuous clock. All three runs produced identical PCM and the same 106,941-byte take over 786,432 frames. This measures computation and scheduling on the test host. It cannot establish audio device delivery.

| Frames | Blocks | Budget ms | P99 ms | Max ms | Over budget |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 128 | 6,144 | 2.667 | 0.757 | 3.919 | 3 |
| 256 | 3,072 | 5.333 | 1.940 | 4.917 | 0 |
| 512 | 1,536 | 10.667 | 1.381 | 3.115 | 0 |

Both automated keyboard recordings recognised the transposed figure in bar 5, returned bar 3 literally at bar 9 and played an Echo with a new step 13 at bar 25. The operator queued each return in real time. The test checked the saved notes and accents, unchanged backing score, History export, A/B playback and reopening in a fresh browser.

**The zero-underrun target remains open.** The first muted Linux Chromium run reported 3 underruns at 512 frames. The final build reported 7 over 3,986 blocks at 48 kHz with zero graph jumps. Neither the block budget nor the absence of a graph discontinuity guarantees delivery. The raw browser and isolated worklet reports are in Timing. Physical audio and MIDI latency, hardware TB-303 listening validation and native Mac work remain outstanding.
