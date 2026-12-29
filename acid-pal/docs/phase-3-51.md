# ACID PAL · Four personalities for Astra 6.3

Play **Personalities.wav** to hear four eight-bar variations of bars 49–56 of The Harmonica. Each uses the same Rust Evolution voice at 142 BPM, the same swing and the same original score. The four 48 kHz, 24-bit mono prints have a half-second gap between them in the reel.

| Start | Style | Listen for | Attacks | Accents | Slides |
| --- | --- | --- | ---: | ---: | ---: |
| 0:00 | Hypnotic | A two-bar pulse with gaps and a low filter settling toward 142 Hz | 74 | 12 | 23 |
| 0:14 | Industrial | Short low accents grouped in threes and twos, with an early filter push | 91 | 32 | 20 |
| 0:28 | Psychedelic | A shifting pickup sliding between registers under a resonant sweep | 86 | 24 | 28 |
| 0:42 | Peak Time | Offbeat octave doubles building toward a late 2,470 Hz lift | 97 | 34 | 23 |

**Comparison.json** contains the exact start times, levels, articulation counts and automation targets. Each print uses one gain adjustment. The four individual histories preserve separate pending alternatives. **Personalities.history.json** puts all four on the same version for direct comparison.

## Play in Effect Knobs

1. Open **Chain-3.51.html** in a desktop browser. Use **Open** to load **Personalities.history.json**. In History select a plan, choose **A/B Review** and listen to both sides. **Later** leaves it pending. Accepting one changes the song and makes the others stale. Keep a copy of the original file.
2. For a fresh draft, select **AP-001** and **49 Heat**. The Astra row shows bars 49–56. Set IN and OUT to choose a shorter phrase. For a longer selection the row starts at the selected bar and covers up to eight bars.
3. Press a personality button to open its pending A/B review. The original score remains unchanged until acceptance. **Save History** keeps the alternatives. During a live reply only notes go to the deck. The producer retains the knobs. To hear the complete filter contour, use A/B review or an accepted score.

## Ask Astra

Use jam_context with a short span on the current version.

```json
{"first":49,"last":56,"personality":"psychedelic"}
```

Choose hypnotic, industrial, psychedelic or peak_time. For a saved performance, add respond_to with an earlier complete call bar, performance=true and memory=true. Follow personality.wait. Rehearse personality.plan using the same first, last, head and tip. Only submit on the producer's instructions. The supplied demos use a scripted MCP client. They require no model access.

To prepare a project with a preferred style, use the operator tool from Source/acid-pal with a fresh destination.

```sh
python3 tools/astra-session.py /tmp/acid-lab ../../Personalities.history.json --role performer --focus 49 56 --personality hypnotic --pal ../../Linux-x86_64/acid-pal
```

## Reproduce and verify

Use the project dependencies, Rust with wasm32-unknown-unknown, Python 3, FFmpeg, Node 24 and Playwright with Chromium. Use a fresh demo directory.

```sh
cargo build --release --locked --features arrangement
python3 tools/personality-demo.py /tmp/acid-351
cargo test --release --locked --features arrangement --lib --bin acid-pal --test allocations --test arrangement --test mcp --test history --test song_review --test punch
cd player
npm run chain
ACID_PAL_PERSONALITY_GALLERY=/tmp/acid-351/Personalities.history.json node --test personality-test.mjs scene-merge-test.mjs history-test.mjs chain-test.mjs
ACID_PAL_PERSONALITY=1 python3 check_song_history.py
```

Offline render checks do not establish physical device xrun performance. Hardware listening and native Mac work remain separate.
