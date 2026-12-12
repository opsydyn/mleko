#include "synth.hpp"
#include <array>
#include <fstream>
#include <iostream>
#include <vector>

struct Delay {
    std::vector<Stereo> line;
    int head=0;
    explicit Delay(double seconds): line(lround(sr*seconds)) {}
    Stereo tick(Stereo x, double feedback) {
        Stereo old = line[head];
        line[head] = x+old.swap()*feedback;
        if (++head == int(line.size())) head=0;
        return old;
    }
};
struct Wave {
    std::ofstream out;
    char buf[6*4096];
    int used=0;
    void word(int x,int n=4) {
        for(int i=0;i<n;++i) out.put((x>>(8*i))&255);
    }
    void open(std::string name) {
        out.exceptions(std::ios::badbit | std::ios::failbit);
        out.open("dist/"+name+".wav",std::ios::binary);
        out<<"RIFF"; word(36+frames*6); out<<"WAVEfmt "; word(16);
        word(1,2); word(2,2); word(sr); word(sr*6); word(6,2); word(24,2);
        out<<"data"; word(frames*6);
    }
    void write(Stereo s) {
        for (double x:{s.l,s.r}) {
            if (!std::isfinite(x) || std::abs(x)>=1) throw std::runtime_error("Overload");
            int value = std::lrint(x*8388607.);
            for(int i=0;i<3;++i) buf[used++]=(value>>(8*i))&255;
        }
        if(used==sizeof(buf)) flush();
    }
    void flush() { out.write(buf,used); used=0; }
};
int main() {
    std::ifstream input("dist/score.tsv");
    std::vector<Note> score;
    Note n;
    while(input>>n.start>>n.end>>n.part>>n.key>>n.vel) score.push_back(n);
    if(score.empty()) return 1;
    const char *files[]={"stems/01 Kick","stems/02 Clap","stems/03 Hats","stems/04 Ride",
        "stems/05 Percussion","stems/06 Bass","stems/07 Arc","stems/08 Glass",
        "stems/09 Atmosphere","stems/10 Rumble","stems/11 Dub","stems/12 Room","Premaster"};
    Wave wav[13];
    for (int k=0;k<13;++k) wav[k].open(files[k]);
    std::vector<Voice> voices;
    size_t next=0;
    Delay dub(beat*.75), shortEcho(beat*.5), subA(.0937),subB(.149),subC(.063);
    Delay room[] = {Delay(.0713),Delay(.0899),Delay(.1137),Delay(.1379)};
    Pole subLow, subHigh, dl, dr, hl, hr, detector;
    double peak=0;
    for(int i=0;i<frames;++i) {
        double bar = i/(sr*4*beat);
        while(next<score.size() && score[next].start==i) voices.emplace_back(score[next++]);
        Stereo s[13]{};
        constexpr int bus[]={0,1,2,2,3,4,4,5,6,7,8,8};
        for(auto it=voices.begin();it!=voices.end();) {
            if(i-it->e.start>=it->life*sr) { it=voices.erase(it); continue; }
            int k=bus[it->e.part];
            s[k]=s[k]+it->sample(i,bar);
            ++it;
        }
        // Peak detector with fast attack, exponential release and 5:1 compression.
        double key=std::abs(s[0].l);
        double env=detector.low(key,key>detector.z?.048:.00032);
        double gain=std::pow(.13/std::max(.13,env),.8);
        Stereo kick=s[0];
        Stereo rumble=subA.tick(kick,.62)+subB.tick(kick,.58)+subC.tick(kick,.56);
        double low=subHigh.high(subLow.low(rumble.l,.015),.0046);
        s[9]=pan(.215*sat(2.3*low)*gain);
        s[5]=s[5]*(.22+.78*gain);
        s[6]=s[6]*(.59+.41*gain);
        s[8]=s[8]*(.41+.59*gain);

        double send=.19+.38*std::pow(fmod(bar,8.)/8.,4);
        Stereo feed=s[7]*.78+s[6]*send+s[4]*.24+s[1]*.12;
        Stereo echo=dub.tick({feed.l,.12*feed.r},.62)+shortEcho.tick({0,feed.r*.46},.43);
        s[10]=Stereo{dl.low(hl.high(echo.l,.035),.44),dr.low(hr.high(echo.r,.035),.44 )}*1.03;
        Stereo wet=s[7]+s[8]*.42+s[1]*.34+s[6]*.28+s[10]*.54;
        for(int j=0;j<4;++j) {
            Stereo r=room[j].tick(wet,.72+j*.028);
            s[11]=s[11]+Stereo{r.l*(j%2?.42:1.),r.r*(j%2?1.:.42)}*.165;
        }
        double fade=clamp((frames-1-i)/(sr*1.65),0.,1.);
        for(int j=0;j<12;++j) {
            s[j]=s[j]*(.39*fade);
            s[12]=s[12]+s[j];
            wav[j].write(s[j]);
        }
        peak=std::max({peak,std::abs(s[12].l),std::abs(s[12].r)});
        wav[12].write(s[12]);
    }
    for(auto &w:wav) w.flush();
    std::cout<<score.size()<<" events, "<<frames<<" frames, premaster peak "<<peak<<"\n";
}
