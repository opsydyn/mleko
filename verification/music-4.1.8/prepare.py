"""Prepare the shared 120 BPM score and native 4.1.8 benchmark."""
import hashlib, json, math, random, subprocess, sys
from array import array
from pathlib import Path

base = Path(__file__).resolve().parent.parent
dest, pack, install = map(Path, sys.argv[1:])
def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

rng = random.Random(418)
music = array('f')
for i in range(48000 * 8):
    t = i / 48000
    beat, u = int(t * 2), t % .5
    note = [45, 41, 48, 43][beat // 4]
    def wave(hz, s):
        return math.sin(2 * math.pi * hz * s)
    kick = .56 * wave(52, u + .014 * (1 - math.exp(-130*u))) * math.exp(-14*u)
    noise = rng.uniform(-1, 1)
    drums = kick + noise * (.11 * math.exp(-65*(u % .25)) + .26*(beat%2)*math.exp(-26*u))
    f = 440 * 2 ** ((note - 69) / 12)
    bass = .20 * wave(f/2, u) * math.sin(math.pi*u*2)**2
    for side in [-1,1]:
        arp = f * 2 ** (([12,19,24,15,12,22,19,27][int(t*4)%8] + side*.05)/12)
        s = u % .25
        pluck = (.15*wave(arp,s) + .045*wave(2*arp,s)) * math.exp(-14*s)
        pad = .065 * sum(wave(f*2**((n+side*.09)/12), t%2) for n in (0,7,15)) * math.sin(math.pi*(t%2)/2)
        music.append(.87*math.tanh(drums + bass + pluck + pad))
with (dest/'music.f32').open('xb') as file:
    music.tofile(file)

rows = json.loads((base/'frame-60-4.1.8/after.json').read_text())['rows']
prior = json.loads((base/'1080p-4.1.8/hd/native.json').read_text())
assert sha(install/'lib/libprojectM-4.dylib') == prior['library']
def score(row):
    data = (pack/row['name']).read_bytes().lower()
    return (4*data.count(b'getblur') + 2*data.count(b'tex2d') +
            4*data.count(b'enabled=1') + data.count(b'per_pixel_') + len(data)//1000)
selected = [next(r for r in rows if r['name']==p['name']) for p in prior['presets']]
selected += sorted([r for r in rows if r not in selected],key=score,reverse=True)[:16]
cases = []
for row in selected:
    assert sha(pack/row['name']) == row['sha256']
    cases.append(dict(name=row['name'],sha256=row['sha256'],score=score(row)))

source = (base/'native/reference.mm').read_text()
source = '#include <chrono>\n' + source[:source.index('static bool capture')] + source[source.index('int main'):]
source = source[:source.index('    const bool portrait')] + """
    const int w = atoi(argv[3]), h = w*9/16, count = atoi(argv[4]);
    FILE* music = fopen(argv[2],"rb");
    if (!music || !count) return 9;
    const bool video = count==480;
    std::vector<unsigned char> pixels(w*h*4), rgb(320*180*3);
""" + source[source.index('    [NSApplication sharedApplication]'):]
source = source[:source.index('    for (int frame=0;')] + """
    glBindFramebuffer(GL_READ_FRAMEBUFFER, 0);
    glReadBuffer(GL_BACK);
    glFinish();
    for(int frame=0; frame<count; ++frame) {
        float pcm[1600];
        if (fread(pcm,sizeof(float),1600,music)!=1600) return 10;
        auto startTime=std::chrono::steady_clock::now();
""" + source[source.index('        for (int start=0;'):source.index('        if (std::getenv("WIDMO_ALL_FRAMES")')] + r"""
        if (!video) {
            glFinish();
            double ms=std::chrono::duration<double,std::milli>(std::chrono::steady_clock::now()-startTime).count();
            printf("%.6f\n",ms);
        } else if(frame%4==0) {
            glBindFramebuffer(GL_READ_FRAMEBUFFER,0);
            glReadBuffer(GL_BACK);
            glReadPixels(0,0,w,h,GL_RGBA,GL_UNSIGNED_BYTE,pixels.data());
            int step=w/320;
            for(int y=0;y<180;y++) for(int x=0;x<320;x++) for(int c=0;c<3;c++)
                rgb[(y*320+x)*3+c]=pixels[((h-1-y*step-step/2)*w+x*step+step/2)*4+c];
            if(fwrite(rgb.data(),1,rgb.size(),stdout)!=rgb.size()) return 11;
        }
        if(glGetError()) return 12;
    }
    fprintf(stderr,"GPU %s\n",glGetString(GL_RENDERER));
    projectm_destroy(engine);
    return 0;
}}
"""
(dest/'music.mm').write_text(source)
subprocess.run(['clang++','-O2','-std=c++17','-Wno-deprecated-declarations','-framework','AppKit',
                '-framework','OpenGL','-I'+str(install/'include'),'-L'+str(install/'lib'),
                '-Wl,-rpath,'+str(install/'lib'),dest/'music.mm','-lprojectM-4','-o',dest/'reference'],check=True)
assert subprocess.check_output([dest/'reference','--version']).strip()==b'4.1.8'
(dest/'manifest.json').write_text(json.dumps(dict(music=sha(dest/'music.f32'),library=prior['library'],
    source=sha(dest/'music.mm'),cases=cases),indent=2)+'\n')
