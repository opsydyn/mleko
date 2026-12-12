// Runs projectM 4.1.3's vertical blur pass (Blur2) on the reference GPU and writes what it
// computes before the target rounds it.
//
//   clang++ -std=c++17 -Wno-deprecated-declarations -framework OpenGL -framework AppKit blur2.mm -o blur2
//   ./blur2 INPUT.rgba SRC_W SRC_H DST_W DST_H EDGE_DARKEN OUT.f32
//
// INPUT.rgba is the horizontal pass's texels, RGBA8, rows as glGetTexImage returns them. OUT.f32
// holds two DST_W x DST_H RGBA32F images, rows as glReadPixels returns them: the pass's colour,
// then (fragment_texture.x, fragment_texture.y, t, 1) with t the edge distance before its sqrt.
// The vertex and fragment shaders and the uniform arithmetic are projectM's own.
#import <AppKit/AppKit.h>
#import <OpenGL/gl3.h>
#include <cstdio>
#include <cstdlib>
#include <vector>

static const char *vertexSource = "#version 330\n"
"precision mediump float;\n"
"\n"
"layout(location = 0) in vec2 vertex_position;\n"
"layout(location = 1) in vec2 vertex_texture;\n"
"\n"
"uniform int flipVertical;\n"
"\n"
"out vec2 fragment_texture;\n"
"\n"
"void main(){\n"
"    gl_Position = vec4(vertex_position, 0.0, 1.0);\n"
"    fragment_texture = vertex_texture;\n"
"\n"
"    // Vertically flip main texture, but not the already blurred ones.\n"
"    if (flipVertical == 1)\n"
"    {\n"
"        fragment_texture.y = 1.0 - fragment_texture.y;\n"
"    }\n"
"}\n";
static const char *blurSource = "#version 330\n"
"precision mediump float;\n"
"\n"
"in vec2 fragment_texture;\n"
"\n"
"uniform sampler2D texture_sampler;\n"
"uniform vec4 _c0; // source texsize (.xy), and inverse (.zw)\n"
"uniform vec4 _c5; // w1,w2,d1,d2\n"
"uniform vec4 _c6; // w_div, edge_darken_c1, edge_darken_c2, edge_darken_c3\n"
"\n"
"out vec4 color;\n"
"\n"
"void main(){\n"
"    // SHORT VERTICAL PASS 2:\n"
"    #define srctexsize _c0\n"
"    #define w1 _c5.x\n"
"    #define w2 _c5.y\n"
"    #define d1 _c5.z\n"
"    #define d2 _c5.w\n"
"    #define edge_darken_c1 _c6.y\n"
"    #define edge_darken_c2 _c6.z\n"
"    #define edge_darken_c3 _c6.w\n"
"    #define w_div   _c6.x\n"
"\n"
"    // note: if you just take one sample at exactly uv.xy, you get an avg of 4\n"
"    // pixels.\n"
"\n"
"    // + moves blur UP, LEFT by TWO-pixel increments! (since texture is 1/2 the\n"
"    // size of blur1_ps)\n"
"    vec2 uv2 = fragment_texture.xy + srctexsize.zw*vec2(0,0);\n"
"\n"
"    vec3 blur =\n"
"    (texture(texture_sampler, uv2 + vec2(0, d1 * srctexsize.w)).xyz +\n"
"    texture(texture_sampler, uv2 + vec2(0, -d1 * srctexsize.w)).xyz) *\n"
"    w1 +\n"
"    (texture(texture_sampler, uv2 + vec2(0, d2 * srctexsize.w)).xyz +\n"
"    texture(texture_sampler, uv2 + vec2(0, -d2 * srctexsize.w)).xyz) *\n"
"    w2;\n"
"    blur.xyz *= w_div;\n"
"\n"
"    // tone it down at the edges (only happens on 1st X pass!)\n"
"    float t = min(min(fragment_texture.x, fragment_texture.y),\n"
"    1.0 - max(fragment_texture.x, fragment_texture.y));\n"
"    t = sqrt(t);\n"
"    t = edge_darken_c1 + edge_darken_c2 * clamp(t * edge_darken_c3, 0.0, 1.0);\n"
"    blur.xyz *= t;\n"
"\n"
"    color.xyz = blur;\n"
"    color.w = 1.0;\n"
"}\n";
static const char *coordSource = "#version 330\n"
    "precision mediump float;\n"
    "in vec2 fragment_texture;\n"
    "out vec4 color;\n"
    "void main(){\n"
    "    float t = min(min(fragment_texture.x, fragment_texture.y),\n"
    "    1.0 - max(fragment_texture.x, fragment_texture.y));\n"
    "    color = vec4(fragment_texture, t, 1.0);\n"
    "}\n";

static GLuint shader(GLenum kind, const char *source) {
  GLuint s = glCreateShader(kind);
  glShaderSource(s, 1, &source, nullptr);
  glCompileShader(s);
  GLint ok = 0;
  glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
  if (!ok) {
    char log[2048];
    glGetShaderInfoLog(s, sizeof log, nullptr, log);
    std::fprintf(stderr, "%s\n", log);
    std::abort();
  }
  return s;
}

static GLuint program(const char *fragment) {
  GLuint p = glCreateProgram();
  glAttachShader(p, shader(GL_VERTEX_SHADER, vertexSource));
  glAttachShader(p, shader(GL_FRAGMENT_SHADER, fragment));
  glLinkProgram(p);
  GLint ok = 0;
  glGetProgramiv(p, GL_LINK_STATUS, &ok);
  if (!ok)
    std::abort();
  return p;
}

int main(int argc, char **argv) {
  @autoreleasepool {
    if (argc != 8)
      return 1;
    const int sw = std::atoi(argv[2]), sh = std::atoi(argv[3]), dw = std::atoi(argv[4]), dh = std::atoi(argv[5]);
    const float edge = static_cast<float>(std::atof(argv[6]));
    std::vector<unsigned char> input(sw * sh * 4);
    FILE *in = std::fopen(argv[1], "rb");
    if (!in || std::fread(input.data(), 1, input.size(), in) != input.size())
      return 1;
    std::fclose(in);

    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
    const auto rect = NSMakeRect(0, 0, 64, 64);
    NSWindow *window = [[NSWindow alloc] initWithContentRect:rect
                                                   styleMask:NSWindowStyleMaskBorderless
                                                     backing:NSBackingStoreBuffered
                                                       defer:NO];
    NSOpenGLPixelFormatAttribute attrs[] = {NSOpenGLPFAOpenGLProfile, NSOpenGLProfileVersion3_2Core,
                                            NSOpenGLPFAAccelerated,   NSOpenGLPFADoubleBuffer,
                                            NSOpenGLPFAColorSize,     24,
                                            0};
    auto format = [[NSOpenGLPixelFormat alloc] initWithAttributes:attrs];
    auto view = [[NSOpenGLView alloc] initWithFrame:rect pixelFormat:format];
    if (!view || !view.openGLContext)
      return 3;
    window.contentView = view;
    [NSApp finishLaunching];
    [view.openGLContext makeCurrentContext];

    // BlurTexture's fullscreen quad.
    const float points[16] = {-1.0, -1.0, 0.0, 0.0, 1.0, -1.0, 1.0, 0.0, -1.0, 1.0, 0.0, 1.0, 1.0, 1.0, 1.0, 1.0};
    GLuint vao, buffer, source, sampler, target, fb;
    glGenVertexArrays(1, &vao);
    glBindVertexArray(vao);
    glGenBuffers(1, &buffer);
    glBindBuffer(GL_ARRAY_BUFFER, buffer);
    glBufferData(GL_ARRAY_BUFFER, sizeof points, points, GL_STATIC_DRAW);
    glEnableVertexAttribArray(0);
    glEnableVertexAttribArray(1);
    glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, 16, nullptr);
    glVertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, 16, (void *)8);

    glGenTextures(1, &source);
    glBindTexture(GL_TEXTURE_2D, source);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, sw, sh, 0, GL_RGBA, GL_UNSIGNED_BYTE, input.data());
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glGenSamplers(1, &sampler);
    glSamplerParameteri(sampler, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glSamplerParameteri(sampler, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glSamplerParameteri(sampler, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glSamplerParameteri(sampler, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);

    glGenTextures(1, &target);
    glActiveTexture(GL_TEXTURE1);
    glBindTexture(GL_TEXTURE_2D, target);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA32F, dw, dh, 0, GL_RGBA, GL_FLOAT, nullptr);
    glGenFramebuffers(1, &fb);
    glBindFramebuffer(GL_FRAMEBUFFER, fb);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, target, 0);
    if (glCheckFramebufferStatus(GL_FRAMEBUFFER) != GL_FRAMEBUFFER_COMPLETE)
      return 3;
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, source);
    glBindSampler(0, sampler);
    glViewport(0, 0, dw, dh);
    glDisable(GL_BLEND);

    // BlurTexture::Update's constants for the short vertical pass.
    const float weights[8] = {4.0f, 3.8f, 3.5f, 2.9f, 1.9f, 1.2f, 0.7f, 0.3f};
    const float w1 = weights[0] + weights[1] + weights[2] + weights[3];
    const float w2 = weights[4] + weights[5] + weights[6] + weights[7];
    const float d1 = 0 + 2 * ((weights[2] + weights[3]) / w1);
    const float d2 = 2 + 2 * ((weights[6] + weights[7]) / w2);
    const float w_div = 1.0f / ((w1 + w2) * 2);
    const float srcWidth = static_cast<float>(sw), srcHeight = static_cast<float>(sh);

    FILE *out = std::fopen(argv[7], "wb");
    std::vector<float> pixels(dw * dh * 4);
    for (const char *fragment : {blurSource, coordSource}) {
      GLuint p = program(fragment);
      glUseProgram(p);
      glUniform1i(glGetUniformLocation(p, "texture_sampler"), 0);
      glUniform1i(glGetUniformLocation(p, "flipVertical"), 0);
      glUniform4f(glGetUniformLocation(p, "_c0"), srcWidth, srcHeight, 1.0f / srcWidth, 1.0f / srcHeight);
      glUniform4f(glGetUniformLocation(p, "_c5"), w1, w2, d1, d2);
      glUniform4f(glGetUniformLocation(p, "_c6"), w_div, (1 - edge), edge, 5.0f);
      glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
      glFinish();
      glReadPixels(0, 0, dw, dh, GL_RGBA, GL_FLOAT, pixels.data());
      if (std::fwrite(pixels.data(), 4, pixels.size(), out) != pixels.size())
        return 1;
    }
    std::fclose(out);
    return 0;
  }
}
