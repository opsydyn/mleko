# Afterglow — Original Mix

An original 138 BPM trance arrangement in A minor. Seven minutes equals 966 quarter notes, or 240 bars in 4/4 plus six beats of decay. The instruments, piano hammer, strings, percussion, noise and effects are generated from code. No audio assets, online services or external MIDI are required.

## Build the record

Use `sh render.sh` from this directory or `bun run render` inside the workspace package. The default engine path is `../music-engine`. To use the [packed engine](../music-engine/README.md) elsewhere, set `MLEKO_ENGINE` to its absolute directory. Allow 2.5 GB free for the render. This replaces the generated material in `dist/`. The tools are Python 3.12 or later, a C++17 compiler, and FFmpeg with libmp3lame, ebur128, aresample and alimiter. The reference environment is arm64 macOS with Python 3.14.4, Apple clang 21.0.0 and FFmpeg 9.0.1. Other math libraries, compilers or encoder versions may produce different bytes.

To compare with the original build after rendering, run

```sh
(cd dist && shasum -a 256 -c ../reference.sha256)
```

The reference covers the WAVs, MP3, MIDI and event score. The two ZIPs are convenience copies, outside the manifest. The project archive includes everything required to rebuild the audio. The stems archive is for immediate mixing.

## Listening map

| Time | Bar | Arrangement                                                   |
| ---- | --- | ------------------------------------------------------------- |
| 0:00 | 1   | Kick, open hat, percussion and a wash of filtered noise       |
| 0:28 | 17  | A pedal bass on the offbeats                                  |
| 0:56 | 33  | Sixteenth-note arpeggio, first full chord cycle and gated pad |
| 1:23 | 49  | High pluck fragments and strings                              |
| 1:51 | 65  | Ride and thicker percussion                                   |
| 2:47 | 97  | Exposed piano statement, strings widening underneath          |
| 3:15 | 113 | Repeat with the full ensemble, then a quiet pulse             |
| 3:43 | 129 | Filter ascent, rising noise and accelerating snare            |
| 4:10 | 145 | First full-band statement after the breath                    |
| 4:38 | 161 | Lower answering line enters                                   |
| 5:06 | 177 | Piano interlude and second build                              |
| 5:34 | 193 | Octave double and answering line over the returning rhythm    |
| 6:02 | 209 | Doubled reply and extended final cadence                      |
| 6:30 | 225 | DJ mix-out with the layers removed in stages                  |
| 6:57 | 241 | Six-beat tail                                                 |

## Musical palette

These were creative directions for the arrangement. All notes were written here, without importing or transcribing the records.

| Reference                   | Direction used in Afterglow                           |
| --------------------------- | ----------------------------------------------------- |
| Energy 52 — Café Del Mar    | Bittersweet release from minor harmony                |
| Three Drives — Greece 2000  | Air around the plucks, wash and stereo echoes         |
| Paul van Dyk — For an Angel | A short opening figure that works alone at the piano  |
| Push — Universal Nation     | A long filter opening over a repeated pulse           |
| Binary Finary — 1998        | Constant sixteenth-note motion under sustained melody |
| System F — Out of the Blue  | Wide detuned lead at the first drop                   |
| Gouryella — Gouryella       | Expanding string voices through the breakdown         |
| Veracocha — Carte Blanche   | Higher octave and answering melody in the last lift   |

## Edit the music

`score.py` is the editable composition. Its zero-based bars and sixteenth-note offsets generate a type 1 MIDI file with one conductor and 17 instrument tracks, plus a render score indexed directly in 48 kHz samples. The theme starts A–E–C–B–A. Its eight two-bar roots are A, F, C, G, D, A, F and E. The E major chord borrows G sharp from harmonic minor. The last cycle changes to A minor one bar early. MIDI stores a rounded 434783 microseconds per beat. Use 138 BPM in the DAW. The file contains the notes, velocities and markers. Synthesis, filter motion, gating and effects are encoded in the project.

`presets.tsv` is loaded directly by the renderer. Keep the rows in MIDI track order. Gain, attack and release are common to every patch. Percussive releases set the voice lifetime. Other columns apply according to the instrument. For the seven-saw family, cutoff is the base in Hz, resonance controls the two-integrator low-pass, spread scales the detune in cents, width scales the seven pan positions, and drive sets the soft saturation. The lead is an original JP-8000-inspired design, with no hardware calibration claimed. Edit the envelope and partial equations in [the shared instrument library](../music-engine/include/mleko/instruments.hpp). The tab-separated patch bank can be edited in a text editor.

[The shared DSP header](../music-engine/include/mleko/dsp.hpp) contains the oscillator, stereo, filter, noise and saturation primitives. The ramp discontinuity correction and base utilities share lineage with Night Current. The stereo seven-oscillator bank and resonant filter were developed for this project. The renderer operates offline, independent of any Mleko UI. It has no live AudioWorklet performance qualification.

`render.cpp` holds the stereo buses, light kick ducking, filtered dotted-eighth and eighth-note cross-delays, and an eight-line diffusing hall with a 28 ms predelay. All sixteen stems start at zero and carry their mix levels. Sum them at unity with tempo warping disabled and no master processing. Keep both the premaster and master muted. Delay and Hall are separate stereo returns. The result matches the premaster to 24-bit rounding precision.

`master.sh` applies low-cut EQ, a gentle high shelf, gain and a 192 kHz lookahead limiter before returning to 48 kHz. `verify.cpp` measures every sample of the stem sum. `check.py` checks WAV format and length, matches the MIDI events against the render score, checks the measured true-peak ceiling and writes SHA-256 hashes.
