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
        prog, shader(GL_VERTEX_SHADER, "#version 150\nin vec2 pos;out float t;noperspective out float u;out vec2 q;void "
                                       "main(){t=float(gl_VertexID);u=t;q=pos;gl_Position=vec4(pos,0,1);}"));
    glAttachShader(prog, shader(GL_FRAGMENT_SHADER,
                                "#version 150\nuniform vec4 color;in float t;noperspective in float u;in vec2 q;out vec4 "
                                "c;void main(){c=vec4(t,u,q.x,color.a);}"));
    glBindAttribLocation(prog, 0, "pos");
    glLinkProgram(prog);
    GLint ok = 0;
    glGetProgramiv(prog, GL_LINK_STATUS, &ok);
    if (!ok)
      return 2;
    glUseProgram(prog);
    glGenTextures(1, &texture);
    glBindTexture(GL_TEXTURE_2D, texture);
    const bool blend = argc > 1;
    glTexImage2D(GL_TEXTURE_2D, 0, blend ? GL_RGBA8 : GL_RGBA32F, w, h, 0, GL_RGBA, blend ? GL_UNSIGNED_BYTE : GL_FLOAT, nullptr);
    glGenFramebuffers(1, &fb);
    glBindFramebuffer(GL_FRAMEBUFFER, fb);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, texture, 0);
    if (glCheckFramebufferStatus(GL_FRAMEBUFFER) != GL_FRAMEBUFFER_COMPLETE)
      return 3;
    glViewport(0, 0, w, h);
    glEnable(GL_LINE_SMOOTH);
    glLineWidth(1);
    glClearColor(0, 0, 0, 0);
    glClear(GL_COLOR_BUFFER_BIT);
    float v[4]; int index = 0;
    static float px[640 * 400 * 4];
    if (blend) {
      // argv: r g b a. Draw every line in order, blended as projectM blends motion vectors, then print RGB rows top-down... as GL rows.
      glUniform4f(glGetUniformLocation(prog, "color"), atof(argv[1]), atof(argv[2]), atof(argv[3]), atof(argv[4]));
      glEnable(GL_BLEND);
      glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
      while (std::scanf("%f %f %f %f", &v[0], &v[1], &v[2], &v[3]) == 4) {
        glBufferData(GL_ARRAY_BUFFER, sizeof(v), v, GL_STREAM_DRAW);
        glDrawArrays(GL_LINES, 0, 2);
      }
      static unsigned char bytes[640 * 400 * 4];
      glReadPixels(0, 0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, bytes);
      std::fwrite(bytes, 1, sizeof(bytes), stdout);
      return glGetError() != GL_NO_ERROR;
    }
    glUniform4f(glGetUniformLocation(prog, "color"), 1.f, 1.f, 1.f, 1.f);
    glDisable(GL_BLEND);
    // Each input line: four clip coordinates. Output: index, GL pixel x, y, coverage, for every lit pixel in its box.
    while (std::scanf("%f %f %f %f", &v[0], &v[1], &v[2], &v[3]) == 4) {
      glClear(GL_COLOR_BUFFER_BIT);
      glBufferData(GL_ARRAY_BUFFER, sizeof(v), v, GL_STREAM_DRAW);
      glDrawArrays(GL_LINES, 0, 2);
      float ax = (v[0] + 1) * 320, ay = (v[1] + 1) * 200, bx = (v[2] + 1) * 320, by = (v[3] + 1) * 200;
      int x0 = std::max(0, (int)std::floor(std::min(ax, bx)) - 3), y0 = std::max(0, (int)std::floor(std::min(ay, by)) - 3);
      int x1 = std::min(w, (int)std::ceil(std::max(ax, bx)) + 3), y1 = std::min(h, (int)std::ceil(std::max(ay, by)) + 3);
      glReadPixels(x0, y0, x1 - x0, y1 - y0, GL_RGBA, GL_FLOAT, px);
      for (int j = 0; j < (x1 - x0) * (y1 - y0); j++)
        if (px[4 * j + 3] != 0)
          std::printf("%d %d %d %.9g %.9g %.9g %.9g\n", index, x0 + j % (x1 - x0), y0 + j / (x1 - x0), px[4 * j + 3], px[4 * j], px[4 * j + 1], px[4 * j + 2]);
      index++;
    }
    return glGetError() != GL_NO_ERROR;
  }
}
