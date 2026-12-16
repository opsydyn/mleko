#include <mleko/offline.hpp>
#include <mleko/effects.hpp>
#include <iostream>

using namespace mleko;
constexpr double bpm = 138;
constexpr int frames = 420 * sr;

struct Mix {
    StereoEcho echo{60./bpm};
    Delay pre{.028};
    Follower detector;
    Hall hall;

    Modulation modulate(size_t part, double bar) const {
        Modulation m;
        if (part == 13 && bar>=128 && bar<144) {
            double u = (bar-128)/16;
            m.cutoffOffset = 210;
            m.cutoffScale = u*u*u;
            m.level = .39+.53*u;
        }
        return m;
    }

    double operator()(std::array<Stereo,16>& s, int i, double bar) {
        double duck = 1-.28*detector.tick(std::abs(s[0].l), .04, .00039);
        for (int j : {4,8,9,10,11}) s[j] = s[j]*duck;
        Stereo send = s[5]*.29+s[6]*.59+s[7]*.17+s[10]*.31+s[11]*.22+s[12]*.35;
        s[14] = echo.tick(send,.16,.46,.76,.38,.046,.46);
        Stereo room = s[1]*.24+s[3]*.18+s[5]*.16+s[6]*.37+s[7]*.33+s[8]*.28+
            s[9]*.17+s[10]*.24+s[11]*.22+s[12]*.24+s[13]*.16+s[14]*.42;
        s[15] = hall.tick(pre.tick(room,0))*1.22;
        double fade = clamp((frames-1-i)/double(sr*2),0.,1.);
        for (double drop : {144.,192.}) {
            if (bar>drop-.52 && bar<drop)
                fade *= .018+.982*clamp((drop-bar-.33)*5.4,0.,1.);
            if (bar>=drop && bar<drop+.001)
                fade *= .018+.982*clamp((bar-drop)*2050,0.,1.);
        }
        return .375*fade;
    }
};

int main() {
    std::ifstream input("dist/score.tsv"), params("presets.tsv");
    std::string label;
    std::getline(params,label);
    std::vector<Part> parts = {
        {0,Model::Kick}, {1,Model::Clap}, {1,Model::Snare}, {2,Model::Tick},
        {2,Model::OpenHat}, {3,Model::Ride}, {3,Model::Wood}, {4,Model::Bass},
        {5,Model::Arp}, {6,Model::Pluck}, {7,Model::Piano}, {8,Model::Strings},
        {9,Model::Gate}, {10,Model::Lead}, {11,Model::Lead}, {12,Model::Lead}, {13,Model::Sweep}
    };
    for (auto& part : parts) {
        auto& p = part.patch;
        if (!(params>>label>>p.gain>>p.attack>>p.release>>p.cutoff>>p.res>>p.spread>>p.width>>p.drive))
            throw std::runtime_error("Invalid preset bank");
    }
    const char* names[] = {"01 Kick","02 Claps and rolls","03 Hats","04 Ride and wood",
        "05 Offbeat","06 Arpeggio","07 Plucks","08 Piano","09 Strings","10 Gated pad",
        "11 Afterglow","12 Octave","13 Answer","14 Sweeps","15 Delay","16 Hall"};
    Renderer<16> player(readScore(input), std::move(parts), bpm);
    Mix mix;
    std::cout << "Premaster peak " << writeStems("dist", names, frames, player, mix) << '\n';
}
