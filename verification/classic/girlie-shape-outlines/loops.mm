#import <AppKit/AppKit.h>
#import <OpenGL/gl3.h>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <initializer_list>
#include <algorithm>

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
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 0, nullptr);
    GLuint prog = glCreateProgram();
    glAttachShader(
        prog, shader(GL_VERTEX_SHADER, "#version 150\nin vec2 pos;void "
                                       "main(){gl_Position=vec4(pos,0,1);}"));
    glAttachShader(prog, shader(GL_FRAGMENT_SHADER,
                                "#version 150\nuniform float alpha;out vec4 "
                                "c;void main(){c=vec4(1,1,1,alpha);}"));
    glBindAttribLocation(prog, 0, "pos");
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
    glViewport(0, 0, w, h);
    glEnable(GL_LINE_SMOOTH);
    glLineWidth(1);
    glEnable(GL_BLEND);
    glBlendFunc(GL_ONE, GL_ONE);
    glClearColor(0, 0, 0, 0);
    glUniform1f(glGetUniformLocation(prog, "alpha"), 1.f);
    // Each input: mode (0 loop, 1 separate lines), n, then n clip points. Output: index, x, y, summed alpha.
    int mode, n, index = 0; static float v[2 * 200]; static float px[640 * 400 * 4]; static float seg[4 * 200];
    while (std::scanf("%d %d", &mode, &n) == 2) {
      float x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (int k = 0; k < n; k++) { std::scanf("%f %f", &v[2 * k], &v[2 * k + 1]);
        x0 = std::fmin(x0, v[2 * k]); x1 = std::fmax(x1, v[2 * k]); y0 = std::fmin(y0, v[2 * k + 1]); y1 = std::fmax(y1, v[2 * k + 1]); }
      glClear(GL_COLOR_BUFFER_BIT);
      if (mode == 0) { glBufferData(GL_ARRAY_BUFFER, 8 * n, v, GL_STREAM_DRAW); glDrawArrays(GL_LINE_LOOP, 0, n); }
      else { for (int k = 0; k < n; k++) { int m = (k + 1) % n; seg[4 * k] = v[2 * k]; seg[4 * k + 1] = v[2 * k + 1]; seg[4 * k + 2] = v[2 * m]; seg[4 * k + 3] = v[2 * m + 1]; }
        glBufferData(GL_ARRAY_BUFFER, 16 * n, seg, GL_STREAM_DRAW); glDrawArrays(GL_LINES, 0, 2 * n); }
      int cx = std::max(0, (int)((x0 + 1) * 320) - 3), cy = std::max(0, (int)((y0 + 1) * 200) - 3);
      int ex = std::min(640, (int)((x1 + 1) * 320) + 4), ey = std::min(400, (int)((y1 + 1) * 200) + 4);
      glReadPixels(cx, cy, ex - cx, ey - cy, GL_RGBA, GL_FLOAT, px);
      for (int j = 0; j < (ex - cx) * (ey - cy); j++)
        if (px[4 * j + 3] != 0)
          std::printf("%d %d %d %.9g\n", index, cx + j % (ex - cx), cy + j / (ex - cx), px[4 * j + 3]);
      index++;
    }
    return glGetError() != GL_NO_ERROR;
  }
}
