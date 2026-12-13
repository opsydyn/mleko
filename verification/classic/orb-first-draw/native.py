"""Add single-frame draw readbacks to a disposable seeded projectM source tree."""
from pathlib import Path
import sys

root = Path(sys.argv[1]) / "src/libprojectM/MilkdropPreset"
helper = r'''
#include <cstdio>
#include <cstdlib>
static int selectedOrbFrame() {
    const char* frame = std::getenv("ORB_FRAME");
    return frame ? std::atoi(frame) : 0;
}
static void captureOrb(const std::string& name) {
    const char* dir = std::getenv("MLEKO_ORB_DRAWS");
    if (!dir) return;
    GLint draw, read, buffer;
    glGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, &draw);
    glGetIntegerv(GL_READ_FRAMEBUFFER_BINDING, &read);
    glBindFramebuffer(GL_READ_FRAMEBUFFER, draw);
    glGetIntegerv(GL_READ_BUFFER, &buffer);
    glReadBuffer(GL_COLOR_ATTACHMENT0);
    std::vector<unsigned char> bytes(640*400*4);
    glReadPixels(0,0,640,400,GL_RGBA,GL_UNSIGNED_BYTE,bytes.data());
    glReadBuffer(buffer);
    glBindFramebuffer(GL_READ_FRAMEBUFFER,read);
    auto path = std::string(dir) + "/" + name + ".rgba";
    FILE* f = std::fopen(path.c_str(),"wb");
    if (!f) std::abort();
    for (int y=399; y>=0; --y)
        if (std::fwrite(bytes.data()+y*640*4,4,640,f)!=640) std::abort();
    if (std::fclose(f)) std::abort();
}
'''
for name in ['MilkdropPreset','CustomShape','Waveform']:
    path = root / (name+'.cpp')
    text = path.read_text()
    anchor = 'namespace libprojectM'
    offset = text.index(anchor)
    text = text[:offset]+helper+text[offset:]
    if name == 'MilkdropPreset':
        anchor = 'm_perPixelMesh.Draw(m_state, m_perFrameContext, m_perPixelContext);'
        text = text.replace(anchor,anchor+'\n    static int orbFrame=0; if (++orbFrame==selectedOrbFrame()) captureOrb("warp");')
        for draw, label in [('wave->Draw(m_perFrameContext);','shapes'),('m_border.Draw(m_perFrameContext);','precomp')]:
            text = text.replace(draw, draw+'\n        if (orbFrame==selectedOrbFrame()) captureOrb("'+label+'");')
    elif name == 'Waveform':
        draw = 'glDrawArrays(drawType, 0, static_cast<GLsizei>(smoothedWave.size()));'
        text = text.replace(draw, draw+'\n            static int orbWave=0; if (orbWave++ / 2 + 1 == selectedOrbFrame()) captureOrb("wave-"+std::to_string((orbWave-1)%2));')
    else:
        anchor = 'for (int instance = 0;'
        text = text.replace(anchor,'static int frameBySlot[4]{}; const bool capture = ++frameBySlot[m_index]==selectedOrbFrame();\n    '+anchor)
        for draw,label in [('glDrawArrays(GL_TRIANGLE_FAN, 0, sides + 2);','fill'),('glDrawArrays(GL_LINE_LOOP, 0, sides);','outline')]:
            text = text.replace(draw,draw+'\n            if (capture) captureOrb(std::to_string(m_index)+"-"+std::to_string(instance)+"-'+label+'");')
    path.write_text(text)
