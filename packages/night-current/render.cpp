#include <mleko/offline.hpp>
#include <mleko/effects.hpp>
#include <iostream>

using namespace mleko;
constexpr double bpm = 134;
constexpr int frames = 360 * sr;

struct Mix {
    StereoEcho echo{60./bpm};
    Room room;
    Rumble rumble;
    Follower detector;

    Modulation modulate(size_t part, double bar) const {
        Modulation m;
        if (part == 8) {
            double rise = clamp(fmod(bar,16.)/15.,0.,1.);
            double sweep = .5+.5*sin(bar*.79);
            m.brightness = (bar<48?.36:bar>=144?1.23:.83)*(.35+rise+.28*sweep);
        }
        return m;
    }

    double operator()(std::array<Stereo,12>& s, int i, double bar) {
        double env = detector.tick(std::abs(s[0].l), .048, .00032);
        double gain = std::pow(.13/std::max(.13,env),.8);
        s[9] = rumble.tick(s[0],gain);
        s[5] = s[5]*(.22+.78*gain);
        s[6] = s[6]*(.59+.41*gain);
        s[8] = s[8]*(.41+.59*gain);
        double send = .19+.38*std::pow(fmod(bar,8.)/8.,4);
        Stereo feed = s[7]*.78+s[6]*send+s[4]*.24+s[1]*.12;
        s[10] = echo.tick(feed,.12,.62,.46,.43,.035,.44)*1.03;
        s[11] = room.tick(s[7]+s[8]*.42+s[1]*.34+s[6]*.28+s[10]*.54);
        return .39*clamp((frames-1-i)/(sr*1.65),0.,1.);
    }
};

int main() {
    std::ifstream input("dist/score.tsv");
    const char* names[] = {"01 Kick","02 Clap","03 Hats","04 Ride","05 Percussion",
        "06 Bass","07 Arc","08 Glass","09 Atmosphere","10 Rumble","11 Dub","12 Room"};
    Renderer<12> player(readScore(input), {
        {0,Fixed::Punch}, {1,Fixed::Clap}, {2,Fixed::ClosedHat}, {2,Fixed::OpenHat},
        {3,Fixed::Ride}, {4,Fixed::Rim}, {4,Fixed::Tom}, {5,Fixed::LadderBass},
        {6,Fixed::Acid}, {7,Fixed::Stab}, {8,Fixed::Ambient}, {8,Fixed::Sweep}
    }, bpm);
    Mix mix;
    std::cout << "Premaster peak " << writeStems("dist", names, frames, player, mix) << '\n';
}
