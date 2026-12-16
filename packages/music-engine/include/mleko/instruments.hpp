#pragma once
#include "dsp.hpp"
#include <variant>

namespace mleko {
struct Note { int start, end, part, key, vel; };

struct Patch {
    double gain=.2, attack=.01, release=.2, cutoff=6000, res=.2, spread=16, width=.7, drive=1;
};

// Sample-accurate controls supplied by the composition, independent of score part numbers.
struct Modulation {
    double brightness=1, cutoffOffset=0, cutoffScale=1, level=1;
};

enum class Fixed { Punch, Clap, ClosedHat, OpenHat, Ride, Rim, Tom, LadderBass, Acid, Stab, Ambient, Sweep };
struct FixedVoice {
    Fixed model;
    Note e;
    double hz, duration, life;
    Noise noise;
    Pole f, h;
    LadderVoice ladder;
    FixedVoice(Note n, Fixed sound): model(sound), e(n), hz(440*exp2((n.key-69)/12.)),
        duration((n.end-n.start)/double(sr)), noise{uint32_t(n.start+31*n.key+19)} {
        constexpr double tails[] = {.43,.29,.084,.213,.52,.13,.34,.023,.055,.55,1.4,0};
        life = tails[static_cast<unsigned>(model)] + (model >= Fixed::LadderBass ? duration : 0);
    }
    Stereo sample(int i, double brightness) {
        double t = (i-e.start)/double(sr), v = e.vel/127.;
        double amp = v*std::min(1., (life-t)*400);
        double x = noise(), w = tau*hz*t, y = 0;
        double rel = std::max(t-duration,0.);
        switch(model) {
        case Fixed::Punch: { // Falling transient, settling on F1 with a clipped midrange knock.
            double phase = tau*(43.65*t+2.9*(1-exp(-42*t))+.58*(1-exp(-500*t)));
            y = 1.65*sin(phase)*exp(-9.5*t)+.26*sin(phase*2)*exp(-15*t);
            return pan(.57*amp*sat(y+.75*x*exp(-600*t)+.43*sin(tau*1650*t)*exp(-420*t))*std::min(1.,t*4200));
        }
        case Fixed::Clap: {
            double env = exp(-140*fmod(t,.009))*(t<.027)+.44*exp(-16*t);
            y = f.low(h.high(x,.135),.67);
            return pan(.42*amp*env*sat(1.6*y), -.08);
        }
        case Fixed::ClosedHat: case Fixed::OpenHat: case Fixed::Ride: {
            bool ride = model==Fixed::Ride, open = model==Fixed::OpenHat;
            double metal = sin(tau*3221*t+3*sin(tau*1881*t)) + sin(tau*5932*t+2*sin(tau*2713*t));
            y = h.high(x + (ride?.71:.16)*metal, .64);
            return pan((ride?.195:.47)*amp*y*exp(-(ride?8:open?17:67)*t),
                       ride?-.32:open?.26:-.2);
        }
        case Fixed::Rim:
            return pan(.18*amp*(sin(tau*517*t)+.65*sin(tau*832*t)+x*exp(-120*t))*exp(-39*t),
                       .4*sin(e.start*.01));
        case Fixed::Tom:
            return pan(.25*amp*sat(1.6*sin(tau*(87.31*t+1.7*(1-exp(-31*t)))))*exp(-11*t),-.16);
        case Fixed::LadderBass: {
            double env = std::min(1.,t*350)*exp(-3*t-220*rel);
            y = ladder.tick(hz, 108+v*320*exp(-39*t),.75,1.85);
            return pan(amp*env*(.355*y-.18*sin(w)));
        }
        case Fixed::Acid: {
            double accent = e.vel>100 ? 1. : .46;
            double cutoff = 310 + brightness*(280+accent*3200*exp(-13*t));
            double glide = e.vel>100 ? .045*exp(-48*t) : 0;
            y = ladder.tick(hz*(1+glide), cutoff, 3.32, 1.65);
            return pan(.363*amp*sat(2.05*y)*std::min(1.,t*650)*exp(-3.7*t-93*rel));
        }
        case Fixed::Stab:
            y = ladder.tick(hz, 475+2600*exp(-22*t),1.5,1.2);
            return pan(.237*amp*y*std::min(1.,t*240)*exp(-7*t-4*rel),.36*sin(e.key));
        case Fixed::Ambient: {
            double env = std::min(1.,t*.86)*exp(-3.4*rel);
            double a = sin(w+1.3*sin(1.7*t))+.38*sin(2.002*w)+.15*sin(3*w);
            double b = sin(w*1.003-.9*sin(2.2*t))+.4*sin(w*1.996);
            return Stereo{a+.4*b,b+.4*a}*(.045*amp*env*(.8+.2*sin(4*t+e.key)));
        }
        case Fixed::Sweep: {
            double u = t/duration, k = e.key==72 ? u*u : exp(-4*u);
            y = f.low(h.high(x,.048), .04+.64*k);
            return pan(.31*amp*k*y, .43*sin(9*t));
        }
        }
        return {};
    }
};

enum class Model { Kick, Clap, Snare, Tick, OpenHat, Ride, Wood, Bass, Arp, Pluck, Piano, Strings, Gate, Lead, Sweep };
struct SynthVoice {
    Model model;
    Note e;
    Patch patch;
    double hz,duration,life;
    Noise rng;
    Unison bank;
    Pole hp,lp;
    Saw bass,sub{.12};
    Lowpass filter;
    SynthVoice(Note n,Model sound,Patch def): model(sound),e(n),patch(def),hz(440*exp2((n.key-69)/12.)),
        duration((n.end-n.start)/double(sr)),life((sound<Model::Bass?0:duration)+def.release),
        rng{uint32_t(n.start+157*n.key+321*n.part+523)} {
        bank.tune(hz,def.spread,def.width,rng);
    }
    Stereo sample(int i,double bar, const Modulation& mod) {
        auto& p=patch;
        double t=(i-e.start)/double(sr), v=e.vel/127., w=t*tau*hz;
        double level=p.gain*v*std::min(1.,t/p.attack)*std::min(1.,(life-t)*290);
        double rel=std::max(0.,t-duration);
        if(rel>0) level*=exp(-6*rel/p.release);
        double z=rng();
        switch(model) {
        case Model::Kick: {
            double a=tau*(55*t+2.15*(1-exp(-52*t))+.46*(1-exp(-630*t)));
            return pan(level*sat(p.drive*(sin(a)+.19*sin(2*a)*exp(-23*t))*exp(-10*t)
                          +.85*(z+.44*sin(tau*2280*t))*exp(-640*t)));
        }
        case Model::Clap: case Model::Snare: {
            bool clap=model==Model::Clap;
            double env=clap?((t<.03)*exp(-155*fmod(t,.01))+.48*exp(-15*t)):exp(-16*t);
            double noise=filter.tick(hp.high(z,clap?.107:.065),p.cutoff,p.res);
            double body=clap?0:.54*sin(tau*(189*t+.74*(1-exp(-65*t))))*exp(-24*t);
            return pan(level*sat(p.drive*(env*noise+body)),clap?-p.width:p.width);
        }
        case Model::Tick: case Model::OpenHat: case Model::Ride: {
            double ring=sin(tau*4280*t+3*sin(tau*1810*t))+.75*sin(tau*6311*t+2*sin(tau*3187*t));
            double y=hp.high(z+(model==Model::Ride?.59:.13)*ring,.65);
            return pan(level*y*exp(-3.9*t/p.release),model==Model::OpenHat?p.width:-p.width);
        }
        case Model::Wood:
            return pan(level*sat(p.drive*(sin(w+2*(1-exp(-92*t)))+.32*z*exp(-72*t)))*exp(-23*t),
                       e.key==63?p.width:-p.width);
        case Model::Bass: {
            double y=.85*bass.tick(hz/sr)+.42*sub.tick(hz*exp2(p.spread/1200)/sr);
            double out=filter.tick(y,130+p.cutoff*exp(-19*t),p.res);
            return pan(level*sat(p.drive*out-.38*sin(w))*exp(-2*t));
        }
        case Model::Arp: {
            double sweep=.45+.35*sin(bar*.39)+.18*sin(bar*.94);
            double y=filter.tick(bass.tick(hz/sr)+.42*sub.tick(2*hz/sr),
                470+p.cutoff*(.21+sweep)*exp(-27*t),p.res);
            return pan(level*sat(p.drive*y)*exp(-9*t),p.width*sin(.003*e.start));
        }
        case Model::Pluck:
            return pan(level*(sin(w+1.78*exp(-18*t)*sin(3*w))+.43*sin(2.004*w)*exp(-7*t))
                       *exp(-4*t),p.width*sin(e.key));
        case Model::Piano: {
            // Struck strings with inharmonic partials and a short hammer transient.
            double tone=sin(w)+.53*sin(2.0007*w)*exp(-1.4*t)+.3*sin(3.002*w)*exp(-2.4*t)
                +v*.21*sin(4.01*w)*exp(-4*t)+.15*sin(6.03*w)*exp(-7*t)+.16*z*exp(-140*t);
            double twin=sin(w*exp2(p.spread/1200));
            double out=filter.tick(tone+.47*twin,p.cutoff,p.res);
            return pan(level*out*exp(-(1.+hz*.0012)*t),p.width*clamp((e.key-60)/18.,-1.,1.));
        }
        case Model::Sweep: {
            double u=clamp(t/duration,0.,1.);
            double shape=e.key==72?u*u:exp(-4*u);
            double air=filter.tick(hp.high(z,.046),340+p.cutoff*shape,p.res);
            return pan(level*air*shape,p.width*sin(t*3.6));
        }
        case Model::Lead: case Model::Strings: case Model::Gate: {
            double motion=sin(bar*1.57+.174*e.key);
            double cutoff=p.cutoff*(.74+.15*motion+.1*sin(2.7*t));
            double vibrato=.0019*sin(31*t+.3*e.key)*std::min(1.,t*2.);
            if(model==Model::Strings) {
                level*=.81+.16*motion;
                cutoff*=.5+.25*sin(1.12*bar);
            } else if(model==Model::Gate) {
                double phase=fmod(8*bar,1.);
                level*=.11+.89*clamp(std::min(phase*12,(.69-phase)*9),0.,1.);
            } else {
                cutoff*=.61+.46*exp(-8*t);
                cutoff=mod.cutoffOffset+cutoff*mod.cutoffScale;
                level*=mod.level;
            }
            return bank.tick(1+vibrato,cutoff,p.res,p.drive)*level;
        }
        }
        return {};
    }
};

class Voice {
    std::variant<FixedVoice,SynthVoice> state;
public:
    Voice(Note n,Fixed model): state(std::in_place_type<FixedVoice>,n,model) {}
    Voice(Note n,Model model,Patch p): state(std::in_place_type<SynthVoice>,n,model,p) {}
    bool ended(int frame) const {
        return std::visit([frame](const auto& v){return frame-v.e.start>=v.life*sr;},state);
    }
    Stereo sample(int frame,double bar,Modulation mod={}) {
        if(auto* v=std::get_if<FixedVoice>(&state)) return v->sample(frame,mod.brightness);
        return std::get<SynthVoice>(state).sample(frame,bar,mod);
    }
};
} // namespace mleko
