# @mleko/music-engine

A header-only C++17 library for deterministic offline stereo synthesis at 48 kHz. The only library dependency is the C++ standard library. The workspace uses Bun to distribute the headers. The renderer has no dependency on Mleko UI, Effect, browser APIs, Python, FFmpeg or an audio device.

## Render a phrase

Save this as `phrase.cpp` and compile with `c++ -std=c++17 -O3 -ffp-contract=off -Iinclude phrase.cpp -o phrase`. Run `mkdir -p stems && ./phrase` in an empty working directory. It writes two 24-bit stems and their sum in `Premaster.wav`.

```cpp
#include <mleko/offline.hpp>

struct Mix {
    mleko::Modulation modulate(size_t, double) const { return {}; }
    double operator()(std::array<mleko::Stereo, 2>&, int, double) { return .35; }
};

int main() {
    using namespace mleko;
    Renderer<2> player({
        {0, 9000, 0, 45, 110}, {0, 18000, 1, 69, 100},
        {12000, 21000, 0, 45, 98}, {24000, 36000, 1, 72, 92}
    }, {{0, Fixed::LadderBass}, {1, Model::Lead}}, 120);
    const char* stems[] = {"Bass", "Lead"};
    Mix mix;
    writeStems(".", stems, sr, player, mix);
}
```

## Public headers

| Header                  | Responsibility                                                                                                                |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `mleko/dsp.hpp`         | Stereo, seeded noise, band-limited ramps, saturation, poles, oversampled ladder, state-variable low-pass and seven-saw unison |
| `mleko/instruments.hpp` | Fixed voices, patchable models, note lifetimes and modulation                                                                 |
| `mleko/effects.hpp`     | Delay, stereo echo, rumble, envelope follower, room and feedback hall                                                         |
| `mleko/render.hpp`      | Stateful sample clock, voice scheduling, bus routing and block processing                                                     |
| `mleko/offline.hpp`     | Score stream reader and 24-bit WAV sink                                                                                       |

A note holds start frame, exclusive end frame, part index, MIDI key and velocity. Supply events in ascending start order. Simultaneous events retain input order. Part indices and buses start at zero. A part maps an event to a bus and an instrument independently. `Fixed` selects a fixed sound. `Model` uses a `Patch` with gain, attack and release in seconds, cutoff in Hz, resonance, spread in cents, width and drive. Each model reads the fields relevant to it. The synthesis seed includes timing and, for patchable voices, part identity.

Call `player.process(frameCount, mix, sink)` repeatedly to render into memory. The engine calls `mix.modulate(part, bar)` for each active voice. It calls `mix(stems, frame, bar)` once per frame to process sends and returns and get the output gain. Bars start at zero in 4/4. The sink receives the scaled bus array and its stereo sum for each frame. Copy any samples you want to keep. Include release and effect tails in the requested duration.

The offline scheduler grows and compacts a vector of active voices. Live audio deadlines, variable sample rates and WebAssembly remain unqualified.

## Workspace verification

Run `bun run test` here for a fast C++ test. Run `bun run verify:references` here to pack the engine and rebuild both sibling scores in temporary directories. The full check needs about 4.5 GB free, Bun, C++17, Python 3.12+, FFmpeg with libmp3lame, tar and shasum. It leaves existing renders and reference manifests untouched.

Night Current supplies the ladder brightness automation, bass, percussion, mix and rumble sends. Afterglow supplies the patch bank, filter lift, gate arrangement and hall sends. The two projects own their Python scores, MIDI, stem labels and mastering. Their manifests cover 38 files including all 28 stems. Byte comparisons are specific to the reference toolchain documented by each project.

For a standalone consumer run `bun pm pack` and extract the archive. Point the compiler at `package/include`. Only the headers and package documentation are needed. To run a reference project from another location set `MLEKO_ENGINE` to the absolute path of the extracted package directory.
