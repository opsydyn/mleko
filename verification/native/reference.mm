#import <AppKit/AppKit.h>
#import <OpenGL/gl3.h>
#include <projectM-4/projectM.h>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <string>
#include <unistd.h>

static void failed(const char* file, const char* message, void*) {
    fprintf(stderr, "Preset failed: %s %s\n", file, message);
    exit(2);
}

static bool capture(const char* path, int w, int h) {
    for (auto e = glGetError(); e; e = glGetError()) fprintf(stderr, "Before readback: GL %x\n", e);
    glBindFramebuffer(GL_READ_FRAMEBUFFER, 0);
    glReadBuffer(GL_BACK);
    std::vector<unsigned char> pixels(w * h * 3);
    glReadPixels(0, 0, w, h, GL_RGB, GL_UNSIGNED_BYTE, pixels.data());
    const auto error = glGetError();
    if (error) { fprintf(stderr, "OpenGL read error %x\n", error); return false; }
    auto out = fopen(path, "wb");
    if (!out) return false;
    fprintf(out, "P6\n%d %d\n255\n", w, h);
    for (int y=h-1; y>=0; --y) fwrite(pixels.data() + y*w*3, 3, w, out);
    return fclose(out) == 0;
}

int main(int argc, char** argv) { @autoreleasepool {
    if (argc == 2 && std::string(argv[1]) == "--version") {
        int major, minor, patch;
        projectm_get_version_components(&major, &minor, &patch);
        printf("%d.%d.%d\n", major, minor, patch);
        return 0;
    }
    const bool portrait = argc == 4 && std::string(argv[3]) == "--portrait";
    if (argc != 3 && !portrait) return 1;
    const int w = portrait ? 400 : 640;
    const int h = portrait ? 640 : 400;
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
    const auto rect = NSMakeRect(0,0,w,h);
    NSWindow* window = [[NSWindow alloc] initWithContentRect:rect styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
    NSOpenGLPixelFormatAttribute attrs[] = {NSOpenGLPFAOpenGLProfile, NSOpenGLProfileVersion3_2Core, NSOpenGLPFAAccelerated, NSOpenGLPFADoubleBuffer, NSOpenGLPFAColorSize, 24, 0};
    auto format = [[NSOpenGLPixelFormat alloc] initWithAttributes:attrs];
    auto view = [[NSOpenGLView alloc] initWithFrame:rect pixelFormat:format];
    if (!view || !view.openGLContext) return 3;
    window.contentView = view;
    [view setWantsBestResolutionOpenGLSurface:NO];
    [NSApp finishLaunching];
    [window orderFrontRegardless];
    [[NSRunLoop currentRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.1]];
    [view.openGLContext setView:view];
    [window displayIfNeeded];
    [view.openGLContext update];
    [view.openGLContext makeCurrentContext];
    auto engine = projectm_create();
    if (!engine) return 4;
    for (auto e = glGetError(); e; e = glGetError()) fprintf(stderr, "After context and engine creation: GL %x\n", e);
    if (const char* directory = std::getenv("MLEKO_TEXTURE_DIR")) {
        projectm_set_texture_search_paths(engine, &directory, 1);
    }
    projectm_set_window_size(engine, w, h);
    projectm_set_fps(engine,60);
    projectm_set_preset_switch_failed_event_callback(engine, failed, nullptr);
    projectm_load_preset_file(engine, argv[1], false);
    projectm_set_preset_locked(engine,true);
    for (int frame=0; frame<120; ++frame) {
        float pcm[800*2];
        for (int i=0; i<800; ++i) {
            const double t = (frame*800+i)/48000.0;
            const double gain = frame < 30 ? 0.3 : frame < 78 ? 0.9 : frame == 78 && i < 400 ? 1.0 : 0.0;
            pcm[2*i] = gain*(0.7*sin(2*M_PI*110*t) + 0.12*sin(2*M_PI*5100*t));
            pcm[2*i+1] = gain*0.6*sin(2*M_PI*165*t);
        }
        for (int start=0; start<800; start+=400)
            projectm_pcm_add_float(engine, pcm+2*start, 400, PROJECTM_STEREO);
        projectm_opengl_render_frame(engine);
        if (std::getenv("MLEKO_ALL_FRAMES") || frame==0 || (frame+1)%30==0) {
            auto path = std::string(argv[2]) + "/" + std::to_string(frame+1) + ".ppm";
            if (!capture(path.c_str(),w,h)) return 5;
        }
        [view.openGLContext flushBuffer];

    }
    printf("120 frames on %s\n", glGetString(GL_RENDERER));
    projectm_destroy(engine);
    return 0;
}}
