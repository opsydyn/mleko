#import <Metal/Metal.h>
#include <cstdio>
#include <vector>
// stdin rows: px py ax ay bx by ; stdout: K results per row (%.9g)
static const char *src = R"(
#include <metal_stdlib>
using namespace metal;
kernel void k(device const float *in [[buffer(0)]], device float *out [[buffer(1)]], uint i [[thread_position_in_grid]]) {
  float px = in[6*i], py = in[6*i+1], ax = in[6*i+2], ay = in[6*i+3], bx = in[6*i+4], by = in[6*i+5];
  float2 p = float2(px, py), a = float2(ax, ay), b = float2(bx, by), d = b - a;
  out[8*i+0] = dot(p - a, d) / dot(d, d);
  out[8*i+1] = (px - ax) / (bx - ax);
  out[8*i+2] = (px - ax) * (1.0f / (bx - ax));
  out[8*i+3] = 1.0f - (bx - px) / (bx - ax);
  out[8*i+4] = dot(p - a, d / dot(d, d));
  out[8*i+5] = length(p - a) / length(d);
  out[8*i+6] = (px - ax) * d.x / (d.x * d.x + d.y * d.y);
  out[8*i+7] = precise::divide(dot(p - a, d), dot(d, d));
}
)";
int main(int argc, char **argv) {
  @autoreleasepool {
    std::vector<float> in; float v[6];
    while (std::scanf("%f %f %f %f %f %f", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5]) == 6) in.insert(in.end(), v, v + 6);
    size_t n = in.size() / 6;
    id<MTLDevice> dev = MTLCreateSystemDefaultDevice();
    MTLCompileOptions *opt = [MTLCompileOptions new];
    opt.fastMathEnabled = argc > 1 ? NO : YES;
    NSError *err = nil;
    id<MTLLibrary> lib = [dev newLibraryWithSource:[NSString stringWithUTF8String:src] options:opt error:&err];
    if (!lib) { fprintf(stderr, "%s\n", err.description.UTF8String); return 1; }
    id<MTLComputePipelineState> ps = [dev newComputePipelineStateWithFunction:[lib newFunctionWithName:@"k"] error:&err];
    id<MTLBuffer> bi = [dev newBufferWithBytes:in.data() length:in.size() * 4 options:MTLResourceStorageModeShared];
    id<MTLBuffer> bo = [dev newBufferWithLength:n * 8 * 4 options:MTLResourceStorageModeShared];
    id<MTLCommandQueue> q = [dev newCommandQueue]; id<MTLCommandBuffer> cb = [q commandBuffer]; id<MTLComputeCommandEncoder> e = [cb computeCommandEncoder];
    [e setComputePipelineState:ps]; [e setBuffer:bi offset:0 atIndex:0]; [e setBuffer:bo offset:0 atIndex:1];
    [e dispatchThreads:MTLSizeMake(n, 1, 1) threadsPerThreadgroup:MTLSizeMake(64, 1, 1)]; [e endEncoding]; [cb commit]; [cb waitUntilCompleted];
    float *o = (float *)bo.contents;
    for (size_t i = 0; i < n; i++) { for (int k = 0; k < 8; k++) printf(k ? " %.9g" : "%.9g", o[8 * i + k]); printf("\n"); }
  }
}
