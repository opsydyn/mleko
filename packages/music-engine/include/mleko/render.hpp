#pragma once
#include "instruments.hpp"
#include <array>
#include <limits>
#include <stdexcept>
#include <vector>

namespace mleko {
struct Part {
    size_t bus;
    std::variant<Fixed, Model> sound;
    Patch patch{};

    Voice start(Note n) const {
        if (auto* preset = std::get_if<Fixed>(&sound)) return Voice(n, *preset);
        return Voice(n, std::get<Model>(sound), patch);
    }
};

// An offline block renderer. Keep insertion order, including simultaneous
// attacks and release tails, so floating-point sums don't depend on block size.
template<size_t Buses>
class Renderer {
    struct Active {
        size_t part;
        Voice voice;
    };
    std::vector<Note> events;
    std::vector<Part> parts;
    std::vector<Active> active;
    double framesPerBar;
    int frame = 0;
    size_t next = 0;
public:
    Renderer(std::vector<Note> score, std::vector<Part> instruments, double bpm)
        : events(std::move(score)), parts(std::move(instruments)), framesPerBar(sr*4*(60./bpm)) {
        if (!(bpm > 0 && std::isfinite(bpm) && std::isfinite(framesPerBar)))
            throw std::invalid_argument("Invalid tempo");
        for (const auto& part : parts) {
            if (part.bus >= Buses) throw std::invalid_argument("Unknown bus");
            if (!(part.patch.attack > 0 && part.patch.release > 0))
                throw std::invalid_argument("Invalid envelope");
        }
        int last = 0;
        for (const auto& n : events) {
            if (n.start < last || n.end <= n.start || n.part < 0 || size_t(n.part) >= parts.size()
                || n.key < 0 || n.key > 127 || n.vel < 0 || n.vel > 127)
                throw std::invalid_argument("Invalid or unordered note");
            last = n.start;
        }
    }

    template<class Mixer, class Sink>
    void process(int count, Mixer& mix, Sink&& sink) {
        if (count < 0 || count > std::numeric_limits<int>::max()-frame)
            throw std::invalid_argument("Invalid block size");
        for (int end = frame + count; frame < end; ++frame) {
            const double bar = frame / framesPerBar;
            while (next < events.size() && events[next].start == frame) {
                const Note n = events[next++];
                active.push_back({size_t(n.part), parts[n.part].start(n)});
            }
            std::array<Stereo, Buses> stems{};
            for (auto it = active.begin(); it != active.end();) {
                if (it->voice.ended(frame)) {
                    it = active.erase(it);
                    continue;
                }
                auto& bus = stems[parts[it->part].bus];
                bus = bus + it->voice.sample(frame, bar, mix.modulate(it->part, bar));
                ++it;
            }
            const double gain = mix(stems, frame, bar);
            Stereo master;
            for (auto& stem : stems) {
                stem = stem * gain;
                master = master + stem;
            }
            sink(stems, master);
        }
    }
};
} // namespace mleko
