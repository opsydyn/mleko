// Verify sample alignment, non-silence and reconstruction to 24-bit rounding error.
#include <algorithm>
#include <array>
#include <cmath>
#include <fstream>
#include <iostream>
struct Reader {
    std::ifstream stream;
    unsigned char buffer[3*8192];
    void block() { stream.read(reinterpret_cast<char*>(buffer),sizeof(buffer)); }
    int at(int i) const {
        const auto p=buffer+3*i;
        return (p[0]+256*p[1]+65536*p[2]+8388608)%16777216-8388608;
    }
};
int main(int argc,char **argv) {
    if(argc!=18) return 1;
    Reader r[17];
    double energy[17]{};
    for(int k=0;k<17;++k) {
        r[k].stream.open(argv[k+1],std::ios::binary);
        r[k].stream.seekg(0,std::ios::end);
        if(r[k].stream.tellg()!=44+20160000*6) return 2;
        r[k].stream.seekg(44);
    }
    int worst=0;
    for(int start=0;start<40320000;start+=8192) {
        for(auto &file:r) file.block();
        for(int i=0;i<std::min(8192,40320000-start);++i) {
            int diff=0;
            for(int k=0;k<17;++k) {
                int x=r[k].at(i);
                diff+=k==0?-x:x;
                energy[k]+=double(x)*x;
            }
            worst=std::max(worst,std::abs(diff));
        }
    }
    for(int k=0;k<17;++k) {
        if(energy[k]==0) return 3;
        std::cout<<argv[k+1]<<" RMS "<<10*log10(energy[k]/40320000/8388608/8388608)<<" dBFS\n";
    }
    std::cout<<"Maximum stem sum error: "<<worst<<" 24-bit counts\n";
    return worst>8;
}
