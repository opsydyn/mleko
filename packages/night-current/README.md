# Night Current

Original instrumental techno in F minor at 134 BPM, 4/4. Everything from the kick transient to the wash after the last beat is synthesised locally. No samples, online services or plug-ins are required.

## Tutorial

### Render

From this directory run `sh render.sh` or `bun run render`. The script replaces the renders in `dist/`. The default engine path is `../music-engine`. To use the [packed engine](../music-engine/README.md) elsewhere, set `MLEKO_ENGINE` to its absolute directory. Allow 2 GB of space. Use Python 3.12+ with its standard library, a C++17 compiler and FFmpeg with libmp3lame, alimiter and ebur128. The reference build used macOS arm64, Python 3.14.4, Apple clang 21.0.0 and FFmpeg 9.0.1. Other compilers, math libraries and codecs may round samples differently.

The script writes the WAV master, an MP3 listening copy, Premaster.wav, twelve stereo stems, a type 1 MIDI file, the sample-indexed score, loudness measurements and checksums. To compare a rebuild with the supplied reference run `(cd dist && shasum -a 256 -c ../reference.sha256)`. The checksum list covers the audio, score and MIDI. The source files are the editable session.

Open `dist/Night Current.mp3` in the Player. Listen for the bass entering at bar 17. Compare that passage with the bass stem to hear which part of the mix it supplies.

## How-to guides

### Edit and remix

- Edit `score.py` to change the harmony, arrangement, velocity, microtiming or note lengths. Bar numbers in code start at zero. The tempo and duration also appear in the renderer and validation code, so keep these fixed for a direct rebuild.
- [The shared instrument library](../music-engine/include/mleko/instruments.hpp) defines the instruments. Arc, Glass and Undertow share a custom four-times oversampled virtual analogue voice with detuned ramp oscillators and a driven four-stage feedback ladder. The bass adds a sine fundamental. Noise seeds derive from each note. Pressure uses MIDI note 60 for a downwash and 72 for a riser.
- `render.cpp` sets the effects sends, delay feedback, panning and kick-keyed compression. The kick feeds three short feedback delays for the rumble. The dub return alternates channels at dotted-eighth and eighth-note intervals.
- Import all twelve WAV stems at time zero with stereo balance centred, gain at unity, warping disabled and no additional normalisation. They include sidechain gain changes and separate wet returns. They reconstruct the premaster within 24-bit rounding. Leave the master and premaster muted when playing the stems.
- The MIDI has a conductor track and twelve note tracks. Set the DAW to 134 BPM. Standard MIDI tempo rounds to 447761 microseconds per quarter. MIDI carries note data and section markers. The patches, modulation, audio routing and effects live in the code.
- `master.sh` applies a 26 Hz high-pass, a gentle high shelf, gain and a 192 kHz lookahead limiting stage before returning to 48 kHz. Run it separately to remaster an existing premaster.
- `verify.cpp` compares every sample of the stem sum against the premaster. `check.py` decodes MIDI and matches all note events to the synthesis score, checks WAV geometry, enforces a -1 dBTP ceiling and computes the manifest.

## Reference

The package name is `@opsydyn/night-current`. [render.sh](render.sh) orchestrates the build. [reference.sha256](reference.sha256) lists the expected outputs.

### Arrangement

| First bar (one-based) | Section                                                         |
| --------------------- | --------------------------------------------------------------- |
| 1                     | Intake, kick and hats over a rising pad                         |
| 17                    | Rolling bass enters                                             |
| 33                    | Arc motif, initially leaving space between the phrases          |
| 65                    | Ride and full hook                                              |
| 81                    | Suspension, kick drops out and the hook returns halfway through |
| 97                    | First drop                                                      |
| 129                   | Vacuum, chord echoes and a second build                         |
| 145                   | Second drop, brighter filter and octave answers from bar 161    |
| 177                   | Release, melody clears for mixing out                           |
| 193                   | Runout                                                          |
| 201                   | One bar of decay to silence                                     |

## Explanation

The score places events at sample positions. The MIDI file carries the corresponding notes and section markers, while the synthesiser generates the sound. Summing the stems reconstructs the premaster because the wet returns are separate tracks. The mastered file also includes filtering and limiting, so use the premaster when checking the sum.
