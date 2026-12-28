// Optional SIMD pixel kernel. Blood supplies the actual mesh, timing and
// choreography. This module just rasterizes an anti-aliased filament into
// the same RGBA surface used by the CPU stage. No system or library calls.
#include <wasm_simd128.h>
#define W 1920
#define H 1080
static unsigned pixels[W*H];
static float ramps[3][W][4];

unsigned *surface(void) {return pixels;}
float *ramp(int n) {return ramps[n][0];}

static inline v128_t shade(v128_t shade, float coverage) {
    v128_t colour = wasm_f32x4_mul(shade,wasm_f32x4_splat(coverage));
    return wasm_i32x4_trunc_sat_f32x4(wasm_f32x4_nearest(colour));
}
static inline void raster(double x0,double y0,double x1,double y1,int n,double alpha,int horizontal) {
    double a=horizontal?x0:y0, b=horizontal?y0:x0;
    double c=horizontal?x1:y1, d=horizontal?y1:x1;
    int first=(int)__builtin_ceil(a<c?a:c), end=(int)__builtin_ceil(a<c?c:a);
    int length=horizontal?W:H, extent=horizontal?H:W;
    if(first<0)first=0;
    if(end>length)end=length;
    if(first>=end)return;
    double slope=(d-b)/(c-a);
    b+=(first-a)*slope;
    alpha*=__builtin_sqrt(1+slope*slope);
    for(int i=first;i<end;i++,b+=slope){
        if(!(b>=0 && b<extent-1))continue;
        int k=(int)b, column=horizontal?i:k;
        unsigned *base=pixels+(horizontal?k:i)*W+column;
        unsigned *other=base+(horizontal?W:1);
        double f=(b-k)*alpha;
        v128_t ink=wasm_v128_load(ramps[n][column]);
        v128_t pair=wasm_i16x8_narrow_i32x4(shade(ink,alpha-f),shade(ink,f));
        v128_t colour=wasm_u8x16_narrow_i16x8(pair,pair);
        v128_t old=wasm_v128_load32_lane(other,wasm_v128_load32_zero(base),1);
        v128_t result=wasm_u8x16_add_sat(old,colour);
        wasm_v128_store32_lane(base,result,0);
        wasm_v128_store32_lane(other,result,1);
    }
}
void line(double x0,double y0,double x1,double y1,int n,double alpha) {
    if((unsigned)n>=3)return;
    if(__builtin_fabs(x1-x0)>=__builtin_fabs(y1-y0))
        raster(x0,y0,x1,y1,n,alpha,1);
    else raster(x0,y0,x1,y1,n,alpha,0);
}

// Intensity follows the current score, even on successive frames.
static unsigned sky[W*H], lights[1024];
unsigned *haze(void) {return sky;}
unsigned *lens(void) {return lights;}
void backdrop(float intensity) {
    v128_t factor=wasm_i16x8_splat((int)(intensity*256+0.5f));
    v128_t offset=wasm_i16x8_splat(128), base=wasm_i32x4_splat(0xff180c07);
    for(int i=0;i<W*H;i+=4){
        v128_t rgba=wasm_v128_load(sky+i);
        v128_t lo=wasm_i16x8_mul(wasm_u16x8_extend_low_u8x16(rgba),factor);
        v128_t hi=wasm_i16x8_mul(wasm_u16x8_extend_high_u8x16(rgba),factor);
        lo=wasm_u16x8_shr(wasm_i16x8_add(lo,offset),8);
        hi=wasm_u16x8_shr(wasm_i16x8_add(hi,offset),8);
        wasm_v128_store(pixels+i,wasm_u8x16_add_sat(base,wasm_u8x16_narrow_i16x8(lo,hi)));
    }
}
// The optical flare stretches with the lens. Its colour ramp comes from
// the exact same CanvasGradient as Cinema, pre-multiplied on resize.
void flare(float x,float y,float radius,float intensity,float cosA,float sinA,float scale){
    int l=(int)(x-radius),r=(int)(x+radius+1);
    int t=(int)(y-radius),b=(int)(y+radius+1);
    if(l<0)l=0;
    if(t<0)t=0;
    if(r>W)r=W;
    if(b>H)b=H;
    float m=1024.f/radius,factor=m/scale;
    v128_t alpha=wasm_i16x8_splat((int)(intensity*256+.5f));
    for(int i=t;i<b;i++){
        float v=i+.5f-y;
        for(int j=l;j<r;j++){
            float u=j+.5f-x;
            float a=(cosA*u+sinA*v)*factor,c=(cosA*v-sinA*u)*m;
            unsigned k=(unsigned)__builtin_sqrtf(a*a+c*c);
            if(k>=1024)continue;
            unsigned *p=pixels+i*W+j;
            v128_t col=wasm_u16x8_extend_low_u8x16(wasm_v128_load32_zero(lights+k));
            col=wasm_i16x8_add(wasm_i16x8_mul(col,alpha),wasm_i16x8_splat(128));
            col=wasm_u16x8_shr(col,8);
            col=wasm_u8x16_add_sat(wasm_v128_load32_zero(p),wasm_u8x16_narrow_i16x8(col,col));
            wasm_v128_store32_lane(p,col,0);
        }
    }
}

__attribute__((import_module("env"),import_name("sine"))) extern double sine(double);
__attribute__((import_module("env"),import_name("cosine"))) extern double cosine(double);
#include "carbon-live-wheel.h"
#include "carbon-live-eye.h"
