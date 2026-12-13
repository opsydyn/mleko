#pragma once
#include "render.hpp"
#include <fstream>
#include <sstream>
#include <string>

namespace mleko {
struct Wave {
    std::ofstream out;
    char buf[6*4096];
    int used=0;
    void word(int x,int n=4) {
        for(int i=0;i<n;++i) out.put((x>>(8*i))&255);
    }
    void open(const std::string& path, int frames) {
        out.exceptions(std::ios::badbit | std::ios::failbit);
        out.open(path,std::ios::binary);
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

inline std::vector<Note> readScore(std::istream& input) {
    std::vector<Note> score;
    std::string line;
    while(std::getline(input,line)) {
        std::istringstream row(line);
        Note n;
        std::string extra;
        if(!(row>>n.start>>n.end>>n.part>>n.key>>n.vel) || row>>extra)
            throw std::invalid_argument("Invalid score row "+std::to_string(score.size()+1));
        score.push_back(n);
    }
    if(input.bad() || score.empty()) throw std::invalid_argument("Missing or empty score");
    return score;
}

template<size_t N, class Player, class Mixer>
double writeStems(const std::string& dir, const char* const (&names)[N],
                  int frames, Player& player, Mixer& mix) {
    if(frames<=0 || frames>(2147483647-36)/6)
        throw std::invalid_argument("Invalid WAV length");
    std::array<Wave,N+1> files;
    for(size_t j=0;j<N;j++) files[j].open(dir+"/stems/"+names[j]+".wav",frames);
    files[N].open(dir+"/Premaster.wav",frames);
    double peak=0;
    auto sink=[&](const std::array<Stereo,N>& stems,Stereo master) {
        for(size_t j=0;j<N;j++) files[j].write(stems[j]);
        files[N].write(master);
        peak=std::max({peak,std::abs(master.l),std::abs(master.r)});
    };
    for(int i=0;i<frames;i+=512) player.process(std::min(512,frames-i),mix,sink);
    for(auto& file:files) {
        file.flush();
        file.out.close();
    }
    return peak;
}
} // namespace mleko
