// Include after CustomShape.hpp in a disposable projectM 4.1.3 reference build.
#pragma once
#include <cstdio>
#include <cstdlib>
#include <string>
#include <utility>
#include <vector>

namespace {
template <typename Points>
void captureOutlineCoverage(const Points& points)
{
    const char* mode = std::getenv("MLEKO_FLOAT_PROBE");
    if (!mode) return;

    static int draw = 0;
    ++draw;
    std::vector<std::pair<int, int>> pixels;
    if (std::string(mode) == "phase") {
        if (draw > 256) return;
        const int x = 40 * ((draw - 1) % 16);
        const int y = 24 * ((draw - 1) / 16);
        pixels = {{x + 20, y + 8}, {x + 20, y + 9}, {x + 24, y + 13}, {x + 25, y + 13}};
    } else {
        switch (draw) {
            case 52: pixels = {{556, 4}}; break;
            case 57: pixels = {{564, 12}, {565, 12}, {566, 12}}; break;
            case 58: pixels = {{584, 13}, {585, 13}}; break;
            default: return;
        }
    }

    GLint oldDraw, oldRead, oldRenderbuffer;
    GLfloat oldColor[4];
    glGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, &oldDraw);
    glGetIntegerv(GL_READ_FRAMEBUFFER_BINDING, &oldRead);
    glGetIntegerv(GL_RENDERBUFFER_BINDING, &oldRenderbuffer);
    glGetVertexAttribfv(1, GL_CURRENT_VERTEX_ATTRIB, oldColor);

    GLuint framebuffer, attachment;
    glGenFramebuffers(1, &framebuffer);
    glBindFramebuffer(GL_FRAMEBUFFER, framebuffer);
    glGenRenderbuffers(1, &attachment);
    glBindRenderbuffer(GL_RENDERBUFFER, attachment);
    glRenderbufferStorage(GL_RENDERBUFFER, GL_RGBA32F, 640, 400);
    glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_RENDERBUFFER, attachment);
    glDrawBuffer(GL_COLOR_ATTACHMENT0);
    glReadBuffer(GL_COLOR_ATTACHMENT0);
    if (glCheckFramebufferStatus(GL_FRAMEBUFFER) != GL_FRAMEBUFFER_COMPLETE) std::abort();

    // An untouched sample has red zero. A covered fragment has red one and
    // carries smooth-line coverage in alpha before fixed-function blending.
    const GLfloat background[4] = {0, 1, 67.0f / 255.0f, 1};
    glClearBufferfv(GL_COLOR, 0, background);
    glVertexAttrib4f(1, 1, 0, .7f, 1);
    glDisable(GL_BLEND);
    glDrawArrays(GL_LINE_LOOP, 0, static_cast<GLsizei>(points.size()));
    for (auto pixel : pixels) {
        GLfloat rgba[4];
        glReadPixels(pixel.first, 399 - pixel.second, 1, 1, GL_RGBA, GL_FLOAT, rgba);
        std::fprintf(stderr, "probe,%d,%d,%d,%.9g,%.9g,%.9g,%.9g",
                     draw, pixel.first, pixel.second, rgba[0], rgba[1], rgba[2], rgba[3]);
        for (const auto& vertex : points) std::fprintf(stderr, ",%.9g,%.9g", vertex.x, vertex.y);
        std::fputc('\n', stderr);
    }

    glEnable(GL_BLEND);
    glVertexAttrib4fv(1, oldColor);
    glBindFramebuffer(GL_DRAW_FRAMEBUFFER, oldDraw);
    glBindFramebuffer(GL_READ_FRAMEBUFFER, oldRead);
    glBindRenderbuffer(GL_RENDERBUFFER, oldRenderbuffer);
    glDeleteFramebuffers(1, &framebuffer);
    glDeleteRenderbuffers(1, &attachment);
}
} // namespace
