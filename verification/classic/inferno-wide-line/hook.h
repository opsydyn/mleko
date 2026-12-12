// Logs the Metal calls the OpenGL driver makes. hookAll() replaces the drawing and state methods
// of every Metal encoder class with ones that print their arguments to standard error and then
// call the original. setLineWidth: is not in Metal's public headers; the driver calls it.
#import <Metal/Metal.h>
#import <objc/runtime.h>
#include <cstdio>
#include <vector>
static bool hookOn = false;
static void hookAll() {
  unsigned n = 0; Class *classes = objc_copyClassList(&n);
  struct Sel { const char *name; int kind; };
  const Sel sels[] = {
    {"drawPrimitives:vertexStart:vertexCount:", 3}, {"drawPrimitives:vertexStart:vertexCount:instanceCount:", 4},
    {"drawPrimitives:vertexStart:vertexCount:instanceCount:baseInstance:", 5},
    {"drawIndexedPrimitives:indexCount:indexType:indexBuffer:indexBufferOffset:", 10},
    {"drawIndexedPrimitives:indexCount:indexType:indexBuffer:indexBufferOffset:instanceCount:", 11},
    {"drawIndexedPrimitives:indexCount:indexType:indexBuffer:indexBufferOffset:instanceCount:baseVertex:baseInstance:", 12},
    {"setVertexBuffer:offset:atIndex:", 20}, {"setVertexBytes:length:atIndex:", 21}, {"setVertexBufferOffset:atIndex:", 22},
    {"setFragmentBuffer:offset:atIndex:", 23}, {"setFragmentBytes:length:atIndex:", 24},
    {"setRenderPipelineState:", 30}, {"setViewport:", 31}, {"setScissorRect:", 32}, {"setTriangleFillMode:", 33}, {"setCullMode:", 34},
    {"setFrontFacingWinding:", 35}, {"setDepthClipMode:", 36}, {"setProvokingVertexMode:", 37}, {"setLineWidth:", 40}, {"setPointSize:", 41},
  };
  for (unsigned i = 0; i < n; i++) {
    Class c = classes[i];
    const char *cn = class_getName(c);
    if (!strstr(cn, "AGX") && !strstr(cn, "MTL") && !strstr(cn, "Render")) continue;
    for (const Sel &s : sels) {
      SEL sel = sel_registerName(s.name);
      unsigned mc = 0; Method *ms = class_copyMethodList(c, &mc); Method m = nullptr;
      for (unsigned k = 0; k < mc; k++) if (method_getName(ms[k]) == sel) m = ms[k];
      free(ms);
      if (!m) continue;
      IMP orig = method_getImplementation(m); IMP repl = nullptr; const char *name = s.name;
      switch (s.kind) {
        case 3: repl = imp_implementationWithBlock(^(id self, NSUInteger t, NSUInteger a, NSUInteger b) { if (hookOn) fprintf(stderr, "DRAW type %lu start %lu count %lu\n", t, a, b); ((void (*)(id, SEL, NSUInteger, NSUInteger, NSUInteger))orig)(self, sel, t, a, b); }); break;
        case 4: repl = imp_implementationWithBlock(^(id self, NSUInteger t, NSUInteger a, NSUInteger b, NSUInteger ic) { if (hookOn) fprintf(stderr, "DRAW type %lu start %lu count %lu instances %lu\n", t, a, b, ic); ((void (*)(id, SEL, NSUInteger, NSUInteger, NSUInteger, NSUInteger))orig)(self, sel, t, a, b, ic); }); break;
        case 5: repl = imp_implementationWithBlock(^(id self, NSUInteger t, NSUInteger a, NSUInteger b, NSUInteger ic, NSUInteger bi) { if (hookOn) fprintf(stderr, "DRAW type %lu start %lu count %lu instances %lu base %lu\n", t, a, b, ic, bi); ((void (*)(id, SEL, NSUInteger, NSUInteger, NSUInteger, NSUInteger, NSUInteger))orig)(self, sel, t, a, b, ic, bi); }); break;
        case 10: repl = imp_implementationWithBlock(^(id self, NSUInteger t, NSUInteger ic, NSUInteger it, id<MTLBuffer> ib, NSUInteger off) { if (hookOn) { fprintf(stderr, "DRAWINDEXED type %lu count %lu itype %lu off %lu:", t, ic, it, off); const uint8_t *p = (const uint8_t *)[ib contents] + off; for (NSUInteger k = 0; k < ic && k < 12; k++) fprintf(stderr, " %u", it == 0 ? ((const uint16_t *)p)[k] : ((const uint32_t *)p)[k]); fprintf(stderr, "\n"); } ((void (*)(id, SEL, NSUInteger, NSUInteger, NSUInteger, id, NSUInteger))orig)(self, sel, t, ic, it, ib, off); }); break;
        case 11: repl = imp_implementationWithBlock(^(id self, NSUInteger t, NSUInteger ic, NSUInteger it, id<MTLBuffer> ib, NSUInteger off, NSUInteger inst) { if (hookOn) { fprintf(stderr, "DRAWINDEXED type %lu count %lu itype %lu off %lu inst %lu:", t, ic, it, off, inst); const uint8_t *p = (const uint8_t *)[ib contents] + off; for (NSUInteger k = 0; k < ic && k < 12; k++) fprintf(stderr, " %u", it == 0 ? ((const uint16_t *)p)[k] : ((const uint32_t *)p)[k]); fprintf(stderr, "\n"); } ((void (*)(id, SEL, NSUInteger, NSUInteger, NSUInteger, id, NSUInteger, NSUInteger))orig)(self, sel, t, ic, it, ib, off, inst); }); break;
        case 12: repl = imp_implementationWithBlock(^(id self, NSUInteger t, NSUInteger ic, NSUInteger it, id<MTLBuffer> ib, NSUInteger off, NSUInteger inst, NSInteger bv, NSUInteger bi) { if (hookOn) { fprintf(stderr, "DRAWINDEXED type %lu count %lu itype %lu off %lu inst %lu basevertex %ld:", t, ic, it, off, inst, bv); const uint8_t *p = (const uint8_t *)[ib contents] + off; for (NSUInteger k = 0; k < ic && k < 12; k++) fprintf(stderr, " %u", it == 0 ? ((const uint16_t *)p)[k] : ((const uint32_t *)p)[k]); fprintf(stderr, "\n"); } ((void (*)(id, SEL, NSUInteger, NSUInteger, NSUInteger, id, NSUInteger, NSUInteger, NSInteger, NSUInteger))orig)(self, sel, t, ic, it, ib, off, inst, bv, bi); }); break;
        case 20: case 23: repl = imp_implementationWithBlock(^(id self, id<MTLBuffer> b, NSUInteger off, NSUInteger idx) { if (hookOn) { fprintf(stderr, "%s buffer len %lu off %lu index %lu:", name, (unsigned long)[b length], off, idx); const float *p = (const float *)((const uint8_t *)[b contents] + off); if ([b contents]) for (int k = 0; k < 32 && off + 4 * k < [b length]; k++) fprintf(stderr, " %.9g", p[k]); fprintf(stderr, "\n"); } ((void (*)(id, SEL, id, NSUInteger, NSUInteger))orig)(self, sel, b, off, idx); }); break;
        case 21: case 24: repl = imp_implementationWithBlock(^(id self, const void *bytes, NSUInteger len, NSUInteger idx) { if (hookOn) { fprintf(stderr, "%s len %lu index %lu:", name, len, idx); for (NSUInteger k = 0; k < len / 4 && k < 32; k++) fprintf(stderr, " %.9g", ((const float *)bytes)[k]); fprintf(stderr, "\n"); } ((void (*)(id, SEL, const void *, NSUInteger, NSUInteger))orig)(self, sel, bytes, len, idx); }); break;
        case 22: repl = imp_implementationWithBlock(^(id self, NSUInteger off, NSUInteger idx) { if (hookOn) fprintf(stderr, "%s off %lu index %lu\n", name, off, idx); ((void (*)(id, SEL, NSUInteger, NSUInteger))orig)(self, sel, off, idx); }); break;
        case 30: repl = imp_implementationWithBlock(^(id self, id p) { if (hookOn) fprintf(stderr, "PIPELINE %s %s\n", class_getName([p class]), [[p label] UTF8String] ?: ""); ((void (*)(id, SEL, id))orig)(self, sel, p); }); break;
        case 31: repl = imp_implementationWithBlock(^(id self, MTLViewport v) { if (hookOn) fprintf(stderr, "VIEWPORT %g %g %g %g %g %g\n", v.originX, v.originY, v.width, v.height, v.znear, v.zfar); ((void (*)(id, SEL, MTLViewport))orig)(self, sel, v); }); break;
        case 32: repl = imp_implementationWithBlock(^(id self, MTLScissorRect v) { if (hookOn) fprintf(stderr, "SCISSOR %lu %lu %lu %lu\n", v.x, v.y, v.width, v.height); ((void (*)(id, SEL, MTLScissorRect))orig)(self, sel, v); }); break;
        case 40: case 41: repl = imp_implementationWithBlock(^(id self, float v) { if (hookOn) fprintf(stderr, "%s %.9g\n", name, v); ((void (*)(id, SEL, float))orig)(self, sel, v); }); break;
        default: repl = imp_implementationWithBlock(^(id self, NSUInteger v) { if (hookOn) fprintf(stderr, "%s %lu\n", name, v); ((void (*)(id, SEL, NSUInteger))orig)(self, sel, v); }); break;
      }
      method_setImplementation(m, repl);
      if (getenv("HOOKLIST")) fprintf(stderr, "hooked %s %s\n", cn, s.name);
    }
  }
  free(classes);
}
