#pragma once
#include "dsp.hpp"
#include <array>
#include <vector>
#include <stdexcept>

namespace mleko {
struct Delay {
    std::vector<Stereo> line;
    int head=0;
    explicit Delay(double seconds): line(length(seconds)) {}
    static int length(double seconds) {
        if (!(seconds >= 1.0/sr && seconds <= 60))
            throw std::invalid_argument("Delay must be one sample to 60 seconds");
        return int(std::lround(sr*seconds));
    }
    Stereo tick(Stereo x, double feedback) {
        Stereo old = line[head];
        line[head] = x+old.swap()*feedback;
        if (++head == int(line.size())) head=0;
        return old;
    }
};
// Orthogonal feedback matrix, decorrelated stereo pickups and lossy walls.
struct Hall {
    std::array<std::vector<double>,8> line;
    Pole wall[8], hpl,hpr;
    int index[8]{};
    Hall() {
        int sizes[]={1777,2081,2447,2999,3251,3613,4133,4937};
        for(int j=0;j<8;j++) line[j].resize(sizes[j]);
    }
    Stereo tick(Stereo s) {
        double y[8];
        s={hpl.high(s.l,.019),hpr.high(s.r,.019)};
        for(int j=0;j<8;j++) y[j]=line[j][index[j]];
        Stereo result={y[0]+y[2]-y[4]+y[6],y[1]-y[3]+y[5]+y[7]};
        for(int d=1;d<8;d*=2)
            for(int j=0;j<8;j++) if(!(j&d)) {
                double a=y[j]; y[j]+=y[j+d]; y[j+d]=a-y[j+d];
            }
        for(int j=0;j<8;j++) {
            line[j][index[j]]=wall[j].low(y[j],.58)*.297+(j%2?s.r:s.l)*(j&2?-.5:.5);
            if(++index[j]==int(line[j].size())) index[j]=0;
        }
        return result*.38;
    }
};

struct Follower {
    Pole state;
    double tick(double key, double attack, double release) {
        return state.low(key,key>state.z?attack:release);
    }
};

struct Rumble {
    Delay a{.0937}, b{.149}, c{.063};
    Pole low,high;
    Stereo tick(Stereo kick,double gain) {
        Stereo sum=a.tick(kick,.62)+b.tick(kick,.58)+c.tick(kick,.56);
        double bass=high.high(low.low(sum.l,.015),.0046);
        return pan(.215*sat(2.3*bass)*gain);
    }
};

struct Room {
    Delay line[4]={Delay(.0713),Delay(.0899),Delay(.1137),Delay(.1379)};
    Stereo tick(Stereo wet) {
        Stereo sum;
        for(int j=0;j<4;++j) {
            Stereo r=line[j].tick(wet,.72+j*.028);
            sum=sum+Stereo{r.l*(j%2?.42:1.),r.r*(j%2?1.:.42)}*.165;
        }
        return sum;
    }
};

struct StereoEcho {
    Delay dotted, straight;
    Pole dl,dr,hl,hr;
    explicit StereoEcho(double beat): dotted(beat*.75), straight(beat*.5) {}
    Stereo tick(Stereo x, double cross, double feedback, double right,
                double rightFeedback, double highpass, double lowpass) {
        Stereo y=dotted.tick({x.l,cross*x.r},feedback)+straight.tick({0,x.r*right},rightFeedback);
        return {dl.low(hl.high(y.l,highpass),lowpass),dr.low(hr.high(y.r,highpass),lowpass)};
    }
};
} // namespace mleko
