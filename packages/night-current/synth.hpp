#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>

constexpr int sr = 48000, frames = 360 * sr;
constexpr double tau = 6.283185307179586, beat = 60.0 / 134;
using std::clamp;
struct Stereo {
    double l = 0, r = 0;
    Stereo operator+(Stereo x) const { return {l+x.l, r+x.r}; }
    Stereo operator*(double k) const { return {l*k, r*k}; }
    Stereo swap() const { return {r,l}; }
};
Stereo pan(double x, double p = 0) { return {x*(1-p), x*(1+p)}; }
double sat(double x) {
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
struct Note { int start, end, part, key, vel; };
struct Voice {
    Note e;
    double hz, duration, life;
    Noise noise;
    Pole f, h;
    LadderVoice ladder;
    explicit Voice(Note n): e(n), hz(440*exp2((n.key-69)/12.)),
        duration((n.end-n.start)/double(sr)), noise{uint32_t(n.start+31*n.key+19)} {
        constexpr double tails[] = {.43,.29,.084,.213,.52,.13,.34,.023,.055,.55,1.4,0};
        life = tails[e.part] + (e.part >= 7 ? duration : 0);
    }
    Stereo sample(int i, double bar) {
        double t = (i-e.start)/double(sr), v = e.vel/127.;
        double amp = v*std::min(1., (life-t)*400);
        double x = noise(), w = tau*hz*t, y = 0;
        double rel = std::max(t-duration,0.);
        switch(e.part) {
        case 0: { // Falling transient, settling on F1 with a clipped midrange knock.
            double phase = tau*(43.65*t+2.9*(1-exp(-42*t))+.58*(1-exp(-500*t)));
            y = 1.65*sin(phase)*exp(-9.5*t)+.26*sin(phase*2)*exp(-15*t);
            return pan(.57*amp*sat(y+.75*x*exp(-600*t)+.43*sin(tau*1650*t)*exp(-420*t))*std::min(1.,t*4200));
        }
        case 1: {
            double env = exp(-140*fmod(t,.009))*(t<.027)+.44*exp(-16*t);
            y = f.low(h.high(x,.135),.67);
            return pan(.42*amp*env*sat(1.6*y), -.08);
        }
        case 2: case 3: case 4: {
            bool ride = e.part==4, open = e.part==3;
            double metal = sin(tau*3221*t+3*sin(tau*1881*t)) + sin(tau*5932*t+2*sin(tau*2713*t));
            y = h.high(x + (ride?.71:.16)*metal, .64);
            return pan((ride?.195:.47)*amp*y*exp(-(ride?8:open?17:67)*t),
                       ride?-.32:open?.26:-.2);
        }
        case 5:
            return pan(.18*amp*(sin(tau*517*t)+.65*sin(tau*832*t)+x*exp(-120*t))*exp(-39*t),
                       .4*sin(e.start*.01));
        case 6:
            return pan(.25*amp*sat(1.6*sin(tau*(87.31*t+1.7*(1-exp(-31*t)))))*exp(-11*t),-.16);
        case 7: {
            double env = std::min(1.,t*350)*exp(-3*t-220*rel);
            y = ladder.tick(hz, 108+v*320*exp(-39*t),.75,1.85);
            return pan(amp*env*(.355*y-.18*sin(w)));
        }
        case 8: {
            double rise = clamp(fmod(bar,16.)/15.,0.,1.);
            double sweep = .5+.5*sin(bar*.79);
            double accent = e.vel>100 ? 1. : .46;
            double bright = (bar<48?.36:bar>=144?1.23:.83)*(.35+rise+.28*sweep);
            double cutoff = 310 + bright*(280+accent*3200*exp(-13*t));
            double glide = e.vel>100 ? .045*exp(-48*t) : 0;
            y = ladder.tick(hz*(1+glide), cutoff, 3.32, 1.65);
            return pan(.363*amp*sat(2.05*y)*std::min(1.,t*650)*exp(-3.7*t-93*rel));
        }
        case 9:
            y = ladder.tick(hz, 475+2600*exp(-22*t),1.5,1.2);
            return pan(.237*amp*y*std::min(1.,t*240)*exp(-7*t-4*rel),.36*sin(e.key));
        case 10: {
            double env = std::min(1.,t*.86)*exp(-3.4*rel);
            double a = sin(w+1.3*sin(1.7*t))+.38*sin(2.002*w)+.15*sin(3*w);
            double b = sin(w*1.003-.9*sin(2.2*t))+.4*sin(w*1.996);
            return Stereo{a+.4*b,b+.4*a}*(.045*amp*env*(.8+.2*sin(4*t+e.key)));
        }
        default: {
            double u = t/duration, k = e.key==72 ? u*u : exp(-4*u);
            y = f.low(h.high(x,.048), .04+.64*k);
            return pan(.31*amp*k*y, .43*sin(9*t));
        }
        }
    }
};
