"""Instrument CustomWaveform.cpp in a disposable projectM 4.1.3 source checkout."""
from pathlib import Path
import sys

source = Path(sys.argv[1]) / "src/libprojectM/MilkdropPreset/CustomWaveform.cpp"
text = source.read_text()
marker = "    std::vector<ColoredPoint> pointsTransformed(sampleCount);"
draw = "        glDrawArrays(drawType, 0, smoothedVertexCount);"
if text.count(marker) != 1 or text.count(draw) != 1 or "WIDMO_WAVE_CAPTURE" in text:
    raise ValueError("Expected a fresh copy of the pinned waveform implementation")

setup = r"""
    const char* captureDir = std::getenv("WIDMO_WAVE_CAPTURE");
    const std::string mode = std::getenv("WIDMO_WAVE_MODE") ? std::getenv("WIDMO_WAVE_MODE") : "normal";
    static int frame = 0;
    const bool capture = captureDir && m_index == 0 && ++frame <= 2;
"""
before = r"""
        if (capture) {
            if (iteration == 0 || mode != "normal") {
                glClearColor(0, 0, 0, 1);
                glClear(GL_COLOR_BUFFER_BIT);
            }
            if (mode == "replace" || mode == "white") glDisable(GL_BLEND);
            if (mode == "white") {
                glDisableVertexAttribArray(1);
                glVertexAttrib4f(1, 1, 1, 1, 1);
            }
        }
"""
after = r"""
        if (capture) {
            GLint drawFbo, readFbo, viewport[4], src, dst;
            glGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, &drawFbo);
            glGetIntegerv(GL_READ_FRAMEBUFFER_BINDING, &readFbo);
            glGetIntegerv(GL_VIEWPORT, viewport);
            glGetIntegerv(GL_BLEND_SRC_RGB, &src);
            glGetIntegerv(GL_BLEND_DST_RGB, &dst);
            std::fprintf(stderr, "frame %d copy %d framebuffer %d blend factors %x %x\n",
                         frame, iteration, drawFbo, src, dst);
            const auto prefix = std::string(captureDir) + "/" + std::to_string(frame) + "-" + std::to_string(iteration);
            auto save = [&](const char* suffix, const void* data, size_t length) {
                auto* f = std::fopen((prefix + suffix).c_str(), "wb");
                if (!f || std::fwrite(data, 1, length, f) != length || std::fclose(f)) std::abort();
            };
            save(".f32", pointsSmoothed.data(), smoothedVertexCount * sizeof(ColoredPoint));
            glBindFramebuffer(GL_READ_FRAMEBUFFER, drawFbo);
            GLint previousReadBuffer;
            glGetIntegerv(GL_READ_BUFFER, &previousReadBuffer);
            glReadBuffer(drawFbo ? GL_COLOR_ATTACHMENT0 : GL_BACK);
            std::vector<unsigned char> pixels(viewport[2] * viewport[3] * 4);
            glReadPixels(viewport[0], viewport[1], viewport[2], viewport[3], GL_RGBA, GL_UNSIGNED_BYTE, pixels.data());
            save(".rgba", pixels.data(), pixels.size());
            glReadBuffer(previousReadBuffer);
            glBindFramebuffer(GL_READ_FRAMEBUFFER, readFbo);
            glEnableVertexAttribArray(1);
            glEnable(GL_BLEND);
        }
"""
source.write_text("#include <cstdio>\n#include <cstdlib>\n" +
                  text.replace(marker, setup + marker).replace(draw, before + draw + after))
