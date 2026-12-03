// Run on the reference Apple GPU. Input is xyz float32 tuples (zoom, exponent, radius).
#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#include <cstdio>
#include <vector>

int main(int argc, char** argv) {
    if (argc != 2) return 2;
    @autoreleasepool {
        NSData* input = [NSData dataWithContentsOfFile:[NSString stringWithUTF8String:argv[1]]];
        if (!input.length || input.length % (3 * sizeof(float))) return 2;
        NSUInteger count = input.length / (3 * sizeof(float));
        id<MTLDevice> gpu = MTLCreateSystemDefaultDevice();
        if (!gpu) return 3;
        NSString* source = @R"(
#include <metal_stdlib>
using namespace metal;
kernel void zoom(device const float* inputs [[buffer(0)]], device float* outputs [[buffer(1)]],
                 uint i [[thread_position_in_grid]]) {
    const float z = inputs[3 * i], e = inputs[3 * i + 1], r = inputs[3 * i + 2];
    const float exponent = fast::pow(e, 2.0f * r - 1.0f);
    outputs[3 * i] = 1.0f / z;
    outputs[3 * i + 1] = fast::exp2(-exponent * fast::log2(z));
    outputs[3 * i + 2] = fast::powr(z, -exponent);
})";
        NSError* error = nil;
        MTLCompileOptions* options = [MTLCompileOptions new];
        options.fastMathEnabled = YES;
        auto library = [gpu newLibraryWithSource:source options:options error:&error];
        auto pipeline = [gpu newComputePipelineStateWithFunction:[library newFunctionWithName:@"zoom"] error:&error];
        if (!pipeline) { NSLog(@"%@", error); return 3; }
        auto src = [gpu newBufferWithBytes:input.bytes length:input.length options:MTLResourceStorageModeShared];
        auto dst = [gpu newBufferWithLength:input.length options:MTLResourceStorageModeShared];
        auto queue = [gpu newCommandQueue];
        auto cmd = [queue commandBuffer];
        auto encoder = [cmd computeCommandEncoder];
        [encoder setComputePipelineState:pipeline];
        [encoder setBuffer:src offset:0 atIndex:0];
        [encoder setBuffer:dst offset:0 atIndex:1];
        [encoder dispatchThreads:MTLSizeMake(count, 1, 1) threadsPerThreadgroup:MTLSizeMake(MIN(count, pipeline.threadExecutionWidth), 1, 1)];
        [encoder endEncoding];
        [cmd commit];
        [cmd waitUntilCompleted];
        if (cmd.status != MTLCommandBufferStatusCompleted) return 3;
        return fwrite(dst.contents, sizeof(float) * 3, count, stdout) == count ? 0 : 4;
    }
}
