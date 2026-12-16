#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>

namespace mleko {
inline constexpr int sr = 48000;
inline constexpr double tau = 6.283185307179586;
using std::clamp;
struct Stereo {
    double l = 0, r = 0;
    Stereo operator+(Stereo x) const { return {l+x.l, r+x.r}; }
    Stereo operator*(double k) const { return {l*k, r*k}; }
    Stereo swap() const { return {r,l}; }
};
inline Stereo pan(double x, double p = 0) { return {x*(1-p), x*(1+p)}; }
inline double sat(double x) {
    x = clamp(x, -3., 3.);
    return x*(27+x*x)/(27+9*x*x);
}
struct Noise {
    uint32_t seed;
    double operator()() {
        seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5;
        return seed / 2147483648. - 1;
    }
};
struct Pole {
    double z = 0;
    double low(double x, double a) { return z += a*(x-z); }
    double high(double x, double a) { return x-low(x,a); }
};
// Polynomial correction at the discontinuity of a ramp oscillator.
struct Saw {
    double phase = 0;
    double tick(double dt) {
        phase += dt;
        if (phase >= 1) phase -= 1;
        double x = 2*phase-1;
        if (phase < dt) x += std::pow(phase/dt-1, 2);
        if (phase > 1-dt) x -= std::pow((phase-1)/dt+1, 2);
        return x;
    }
};

// Two-integrator state-variable low-pass, with trapezoidal integration.
struct Lowpass {
    double a=0,b=0;
    double tick(double x,double hz,double res) {
        double g=tan((tau*.5/sr)*clamp(hz,30.,18000.)), k=2-1.83*res;
        double v=(a+g*(x-b))/(1+g*(g+k));
        double out=b+g*v;
        a=2*v-a; b=2*out-b;
        return out;
    }
};
struct Unison {
    Saw ramp[7];
    double step[7]{}, balance[7]{};
    Lowpass left,right;
    void tune(double hz,double cents,double width,Noise& rng) {
        constexpr double offset[]={0,-.29,.32,-.64,.58,-1,.97};
        constexpr double pos[]={0,-.57,.57,.96,-.96,-.75,.75};
        for(int j=0;j<7;j++) {
            step[j]=hz*exp2(offset[j]*cents/1200)/sr;
            balance[j]=width*pos[j];
            ramp[j].phase=.5+.49*rng();
        }
    }
    Stereo tick(double pitch,double cutoff,double res,double drive) {
        Stereo mix;
        for(int j=0;j<7;++j)
            mix=mix+pan(ramp[j].tick(step[j]*pitch)*(j==0?.51:.277),balance[j]);
        return {sat(left.tick(mix.l,cutoff,res)*drive),sat(right.tick(mix.r,cutoff,res)*drive)};
    }
};

// Driven four-stage ladder approximation with a saturating feedback path.
// Run two detuned ramps and all four stages at four times the output rate.
struct LadderVoice {
    Saw a, b{.32};
    double stage[4]{};
    double tick(double hz, double cutoff, double resonance, double drive) {
        double g = 1-exp(-tau*cutoff/(4*sr)), sum = 0;
        for (int k=0; k<4; ++k) {
            double x = a.tick(hz/(4*sr)) + .48*b.tick(hz*1.004/(4*sr));
            x = sat(drive*x-resonance*stage[3]);
            for (double &y : stage) {
                y += g*(x-sat(y));
                x = sat(y);
            }
            sum += x;
        }
        return sum*.25;
    }
};
} // namespace mleko
