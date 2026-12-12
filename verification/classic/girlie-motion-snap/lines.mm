#import <AppKit/AppKit.h>
#import <OpenGL/gl3.h>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <initializer_list>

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
    glDisable(GL_BLEND);
    glClearColor(0, 0, 0, 0);
    glUniform1f(glGetUniformLocation(prog, "alpha"), 1.f);
    // Each input line: four clip coordinates. Output: index, GL pixel x, y, alpha written.
    float v[4]; int index = 0; static float px[16 * 16 * 4];
    while (std::scanf("%f %f %f %f", &v[0], &v[1], &v[2], &v[3]) == 4) {
      glClear(GL_COLOR_BUFFER_BIT);
      glBufferData(GL_ARRAY_BUFFER, sizeof(v), v, GL_STREAM_DRAW);
      glDrawArrays(GL_LINES, 0, 2);
      int cx = (int)((v[0] + 1) * 320) - 8, cy = (int)((v[1] + 1) * 200) - 8;
      glReadPixels(cx, cy, 16, 16, GL_RGBA, GL_FLOAT, px);
      for (int j = 0; j < 256; j++)
        if (px[4 * j + 3] != 0)
          std::printf("%d %d %d %.9g\n", index, cx + j % 16, cy + j / 16, px[4 * j + 3]);
      index++;
    }
    return glGetError() != GL_NO_ERROR;
  }
}
