#include <mleko/effects.hpp>
#include <mleko/offline.hpp>
#include <cassert>
#include <iostream>

using namespace mleko;

struct Mix {
    Delay delay{.007};
    Modulation modulate(size_t, double) const { return {}; }
    double operator()(std::array<Stereo,3>& s, int, double) {
        s[2] = delay.tick(s[0]+s[1], .4);
        return .5;
    }
};

using Frame = std::array<double,8>;
std::vector<Frame> render(int block) {
    // Same onset, mixed instrument families, a release across a block boundary
    // and a bus whose delay outlives the two dry voices.
    Renderer<3> player({{127,500,0,69,92}, {127,512,1,45,117}, {512,561,1,57,85}},
                       {{0,Model::Lead}, {1,Fixed::LadderBass}}, 120);
    std::vector<Frame> result;
    Mix mix;
    auto collect = [&](const auto& s, Stereo master) {
        assert(master.l == s[0].l+s[1].l+s[2].l);
        assert(master.r == s[0].r+s[1].r+s[2].r);
        result.push_back({s[0].l,s[0].r,s[1].l,s[1].r,s[2].l,s[2].r,master.l,master.r});
    };
    for (int i=0; i<12000; i+=block) player.process(std::min(block,12000-i),mix,collect);
    return result;
}

template<class F> void rejects(F f) {
    try { f(); } catch (const std::invalid_argument&) { return; }
    assert(false);
}

int main() {
    const auto samples = render(12000);
    for (int size : {1, 127, 128, 512}) assert(render(size) == samples);
    for (int i=0; i<127; ++i) assert(samples[i] == Frame{});
    assert(samples[128][0] != 0 && samples[128][2] != 0);
    assert(samples[128][4] == 0 && samples[128+336][4] != 0);
    assert(samples.back()[0] == 0 && samples.back()[2] == 0 && samples.back()[4] != 0);
    rejects([] { Delay delay(0); });
    rejects([] { std::istringstream s("1 2 x"); readScore(s); });
    rejects([] { Renderer<1> r({}, {{1,Fixed::Tom}}, 120); });
    rejects([] { Renderer<1> r({}, {}, 0); });
    rejects([] { Renderer<1> r({{0,10,1,40,64}}, {{0,Fixed::Punch}}, 120); });
    rejects([] { Renderer<1> r({{2,10,0,40,64},{1,8,0,42,64}}, {{0,Fixed::Punch}}, 120); });
    std::cout << "Mixed voices, routing, tails, block boundaries and input checks passed\n";
}
