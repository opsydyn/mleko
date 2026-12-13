// Probe of 1-pixel smooth lines on the reference GPU's OpenGL driver.
//
// Reads line segments from standard input, draws each alone into an RGBA32F target, and prints
// every lit pixel as: segment index, x, y, coverage, and the interpolated window position
// (hexadecimal floats). The first argument picks what is drawn:
//   (none)   the driver's own smooth line, with a varying holding the line's window position
//   0..11    a hand-made quad one pixel either side of the line on its minor axis, in one of
//            twelve triangle orders; 0 is (A-, B-, A+) then (B-, B+, A+)
//   N M      one triangle, M, of quad N
//   100..102 native 1-pixel lines; 300.. taller triangles; 500, 501 triangles twice as long
// REAL=1 reads clip coordinates at 640x400, as projectM's motion vectors give them, with WF=b for
// a window position rounded once, fma(clip, half, half). MIRROR=1 draws the quad with its rows
// reversed.
//
//   clang++ -std=c++17 -Wno-deprecated-declarations -framework OpenGL -framework AppKit quad.mm -o quad
//   REAL=1 WF=b ./quad   < frame-79-segments.txt > smooth.txt
//   REAL=1 WF=b ./quad 0 < frame-79-segments.txt > quad.txt
#import <AppKit/AppKit.h>
#import <OpenGL/gl3.h>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <initializer_list>
#include <algorithm>

#include <cstdint>
#include <cstring>
// Mleko's emulation of the GPU's viewport product.
static float vproduct(float a, float b) {
  uint32_t ua, ub; std::memcpy(&ua, &a, 4); std::memcpy(&ub, &b, 4);
  uint32_t ea = (ua >> 23) & 255, eb = (ub >> 23) & 255;
  if (ea == 0 || eb == 0 || ea == 255 || eb == 255) return a * b;
  uint32_t ma = (ua & 0x7fffff) | 0x800000, mb = (ub & 0x7fffff) | 0x800000;
  uint32_t ah = ma >> 12, al = ma & 0xfff, bh = mb >> 12, bl = mb & 0xfff;
  uint32_t mid = ah * bl + al * bh;
  uint32_t low = ((mid & 0xfff) << 12) + al * bl + 0x400000;
  uint32_t high = ah * bh + (mid >> 12) + (low >> 24);
  uint32_t carry = high >> 23;
  uint32_t mantissa = carry == 1 ? high : (high << 1) | ((low >> 23) & 1);
  uint32_t exponent = ea + eb + carry;
  if (exponent < 128 || exponent > 381) return a * b;
  uint32_t bits = ((ua ^ ub) & 0x80000000u) | ((exponent - 127) << 23) | (mantissa & 0x7fffff);
  float r; std::memcpy(&r, &bits, 4); return r;
}
static GLuint shader(GLenum kind, const char *source) {
  GLuint s = glCreateShader(kind);
  glShaderSource(s, 1, &source, nullptr);
  glCompileShader(s);
  GLint ok = 0;
  glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
  if (!ok)
    std::abort();
  return s;
}

int main(int argc, char **argv) {
  @autoreleasepool {
    
    const int w = 640, h = 400;
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
    const auto rect = NSMakeRect(0, 0, w, h);
    NSWindow *window =
        [[NSWindow alloc] initWithContentRect:rect
                                    styleMask:NSWindowStyleMaskBorderless
                                      backing:NSBackingStoreBuffered
                                        defer:NO];
    NSOpenGLPixelFormatAttribute attrs[] = {NSOpenGLPFAOpenGLProfile,
                                            NSOpenGLProfileVersion3_2Core,
                                            NSOpenGLPFAAccelerated,
                                            NSOpenGLPFADoubleBuffer,
                                            NSOpenGLPFAColorSize,
                                            24,
                                            0};
    auto format = [[NSOpenGLPixelFormat alloc] initWithAttributes:attrs];
    auto view = [[NSOpenGLView alloc] initWithFrame:rect pixelFormat:format];
    if (!view || !view.openGLContext)
      return 3;
    window.contentView = view;
    [view setWantsBestResolutionOpenGLSurface:NO];
    [NSApp finishLaunching];
    [window orderFrontRegardless];
    [[NSRunLoop currentRunLoop]
        runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.1]];
    [view.openGLContext setView:view];
    [window displayIfNeeded];
    [view.openGLContext update];
    [view.openGLContext makeCurrentContext];

    GLuint vao, buffer, texture, fb;
    glGenVertexArrays(1, &vao);
    glBindVertexArray(vao);
    glGenBuffers(1, &buffer);
    glBindBuffer(GL_ARRAY_BUFFER, buffer);
    glEnableVertexAttribArray(0);
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 16, nullptr);
    glVertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, 16, (void *)8);
    GLuint prog = glCreateProgram();
    glAttachShader(prog, shader(GL_VERTEX_SHADER, "#version 150\nin vec2 pos;in vec2 win;noperspective out vec2 q;void "
                                                  "main(){q=win;gl_Position=vec4(pos,0,1);}"));
    glAttachShader(prog, shader(GL_FRAGMENT_SHADER, "#version 150\nnoperspective in vec2 q;out vec4 "
                                                    "c;void main(){c=vec4(q,gl_FragCoord.x,1.);}"));
    glBindAttribLocation(prog, 0, "pos");
    glBindAttribLocation(prog, 1, "win");
    glLinkProgram(prog);
    GLint ok = 0;
    glGetProgramiv(prog, GL_LINK_STATUS, &ok);
    if (!ok)
      return 2;
    glUseProgram(prog);
    glGenTextures(1, &texture);
    glBindTexture(GL_TEXTURE_2D, texture);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA32F, w, h, 0, GL_RGBA, GL_FLOAT, nullptr);
    glGenFramebuffers(1, &fb);
    glBindFramebuffer(GL_FRAMEBUFFER, fb);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, texture, 0);
    if (glCheckFramebufferStatus(GL_FRAMEBUFFER) != GL_FRAMEBUFFER_COMPLETE)
      return 3;
    // A power-of-two viewport, so window = (clip + 1) * half is exact.
    const bool real = std::getenv("REAL") != nullptr;
    const char *wf = std::getenv("WF") ? std::getenv("WF") : "a";
    const float W = real ? 640 : 512, H = real ? 400 : 256;
    glViewport(0, 0, (int)W, (int)H);
    glLineWidth(1);
    glClearColor(0, 0, 0, 0);
    glDisable(GL_BLEND);
    const int variant = argc > 1 ? atoi(argv[1]) : -1;
    const int single = argc > 2 ? atoi(argv[2]) : -1;
    const bool mirror = std::getenv("MIRROR") != nullptr;
    if (variant < 0) glEnable(GL_LINE_SMOOTH);
    // Corner order per variant: indices into {A-, A+, B-, B+}.
    static const int orders[][6] = {
      {0, 2, 1, 2, 3, 1}, {0, 2, 3, 0, 3, 1}, {0, 1, 2, 1, 3, 2}, {0, 3, 2, 0, 1, 3},
      {2, 1, 0, 3, 1, 2}, {1, 0, 2, 1, 2, 3}, {2, 3, 0, 3, 1, 0}, {3, 2, 0, 3, 0, 1},
      {1, 0, 2, 2, 3, 1}, {2, 0, 1, 1, 3, 2}, {0, 1, 2, 2, 1, 3}, {1, 2, 0, 3, 1, 2}};
    double ax, ay, bx, by; int index = 0;
    static float px[640 * 400 * 4];
    // Each input line: window coordinates ax ay bx by, exact in float32.
    float clip[4] = {0, 0, 0, 0};
    auto win = [&](float c, float half) -> float {
      if (wf[0] == 'a') return (float)((float)(c * half) + half);
      if (wf[0] == 'b') return std::fmaf(c, half, half);
      if (wf[0] == 'c') return (float)((float)(c + 1.f) * half);
      return vproduct(c, half) + half;
    };
    while (real ? std::scanf("%f %f %f %f", &clip[0], &clip[1], &clip[2], &clip[3]) == 4 : std::scanf("%lf %lf %lf %lf", &ax, &ay, &bx, &by) == 4) {
      glClear(GL_COLOR_BUFFER_BIT);
      double gax = 0, gay = 0, gbx = 0, gby = 0;
      if (real) { ax = win(clip[0], W / 2); ay = win(clip[1], H / 2); bx = win(clip[2], W / 2); by = win(clip[3], H / 2);
        gax = vproduct(clip[0], W / 2) + W / 2; gay = vproduct(clip[1], H / 2) + H / 2; gbx = vproduct(clip[2], W / 2) + W / 2; gby = vproduct(clip[3], H / 2) + H / 2; }
      auto cx = [&](double x) { return (float)(x / (W / 2) - 1); };
      auto cy = [&](double y) { return (float)(y / (H / 2) - 1); };
      auto snap = [&](double x) { return std::floor(x * 256 + .5) / 256; };
      if (variant < 0) {
        float v[8] = {real ? clip[0] : cx(ax), real ? clip[1] : cy(ay), (float)ax, (float)ay, real ? clip[2] : cx(bx), real ? clip[3] : cy(by), (float)bx, (float)by};
        glBufferData(GL_ARRAY_BUFFER, sizeof(v), v, GL_STREAM_DRAW);
        glDrawArrays(GL_LINES, 0, 2);
      } else if (variant >= 500) {
        // The first-end triangle reaching to twice the line's length: A-, 2B-A moved q pixels, A+.
        const bool xMajor = std::fabs(std::round(bx * 256) - std::round(ax * 256)) >= std::fabs(std::round(by * 256) - std::round(ay * 256));
        const double ox = xMajor ? 0 : 1, oy = xMajor ? 1 : 0, q = variant == 500 ? -1 : 1;
        const double qx = 2 * bx - ax, qy = 2 * by - ay;
        float v[12] = {cx(ax - ox), cy(ay - oy), (float)ax, (float)ay, cx(qx + q * ox), cy(qy + q * oy), (float)qx, (float)qy,
                       cx(ax + ox), cy(ay + oy), (float)ax, (float)ay};
        glBufferData(GL_ARRAY_BUFFER, sizeof(v), v, GL_STREAM_DRAW);
        glDrawArrays(GL_TRIANGLES, 0, 3);
      } else if (variant >= 300) {
        // One triangle on the line's first end: A-, B-, and A- moved h pixels along the minor axis.
        const bool xMajor = std::fabs(std::round(bx * 256) - std::round(ax * 256)) >= std::fabs(std::round(by * 256) - std::round(ay * 256));
        const double ox = xMajor ? 0 : 1, oy = xMajor ? 1 : 0, hgt = std::ldexp(1.0, variant % 100), lo = variant >= 400 ? -hgt / 2 : -1;
        float v[12] = {cx(ax + lo * ox), cy(ay + lo * oy), (float)ax, (float)ay, cx(bx + lo * ox), cy(by + lo * oy), (float)bx, (float)by,
                       cx(ax + (lo + hgt) * ox), cy(ay + (lo + hgt) * oy), (float)ax, (float)ay};
        glBufferData(GL_ARRAY_BUFFER, sizeof(v), v, GL_STREAM_DRAW);
        glDrawArrays(GL_TRIANGLES, 0, 3);
      } else if (variant >= 100) {
        // Native 1-pixel lines moved along the minor axis, carrying the original ends' positions.
        const bool xMajor = std::fabs(std::round(bx * 256) - std::round(ax * 256)) >= std::fabs(std::round(by * 256) - std::round(ay * 256));
        const double ox = xMajor ? 0 : 1, oy = xMajor ? 1 : 0;
        const double offs[3][2] = {{0, 0}, {-.5, .5}, {-.5, .5}};
        const int n = variant == 100 ? 1 : 2;
        float v[16];
        for (int k = 0; k < n; k++) {
          const double o = offs[variant - 100][k];
          const float l[8] = {cx(ax + o * ox), cy(ay + o * oy), (float)ax, (float)ay, cx(bx + o * ox), cy(by + o * oy), (float)bx, (float)by};
          for (int j = 0; j < 8; j++) v[8 * k + j] = l[j];
        }
        glBufferData(GL_ARRAY_BUFFER, sizeof(float) * 8 * n, v, GL_STREAM_DRAW);
        if (variant == 102) { glEnable(GL_BLEND); glBlendFunc(GL_ONE, GL_ONE); }
        glDrawArrays(GL_LINES, 0, 2 * n);
      } else {
        const bool xMajor = real ? std::fabs(snap(gbx) - snap(gax)) >= std::fabs(snap(gby) - snap(gay)) : std::fabs(std::round(bx * 256) - std::round(ax * 256)) >= std::fabs(std::round(by * 256) - std::round(ay * 256));
        const double ox = xMajor ? 0 : 1, oy = xMajor ? 1 : 0;
        const double sax = real ? snap(gax) : ax, say = real ? snap(gay) : ay, sbx = real ? snap(gbx) : bx, sby = real ? snap(gby) : by;
        const double c[4][4] = {{sax - ox, say - oy, ax, ay}, {sax + ox, say + oy, ax, ay}, {sbx - ox, sby - oy, bx, by}, {sbx + ox, sby + oy, bx, by}};
        float v[24];
        for (int k = 0; k < 6; k++) {
          const double *p = c[orders[variant][k]];
          v[4 * k] = cx(p[0]); v[4 * k + 1] = mirror ? -cy(p[1]) : cy(p[1]); v[4 * k + 2] = (float)p[2]; v[4 * k + 3] = (float)p[3];
        }
        glBufferData(GL_ARRAY_BUFFER, sizeof(v), v, GL_STREAM_DRAW);
        glDrawArrays(GL_TRIANGLES, single < 0 ? 0 : 3 * single, single < 0 ? 6 : 3);
      }
      int x0 = std::max(0, (int)std::floor(std::min(ax, bx)) - 3), y0 = std::max(0, (int)std::floor(std::min(ay, by)) - 3);
      int x1 = std::min(w, (int)std::ceil(std::max(ax, bx)) + 3), y1 = std::min(h, (int)std::ceil(std::max(ay, by)) + 3);
      if (mirror) { const int t = y0; y0 = std::max(0, (int)H - y1); y1 = std::min(h, (int)H - t); }
      glReadPixels(x0, y0, x1 - x0, y1 - y0, GL_RGBA, GL_FLOAT, px);
      for (int j = 0; j < (x1 - x0) * (y1 - y0); j++)
        if (px[4 * j + 3] != 0)
          std::printf("%d %d %d %a %a %a\n", index, x0 + j % (x1 - x0), mirror ? (int)H - 1 - (y0 + j / (x1 - x0)) : y0 + j / (x1 - x0), px[4 * j + 3], px[4 * j], px[4 * j + 1]);
      index++;
    }
    return glGetError() != GL_NO_ERROR;
  }
}
