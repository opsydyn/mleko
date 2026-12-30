// Full-resolution wheel for the live stage. The JS projector adds the sixteen
// lamps separately. Keep all strokes and discs additive on the filament bed.
#ifndef CARBON_LIVE_WHEEL_H
#define CARBON_LIVE_WHEEL_H

static inline v128_t wheel_ink(unsigned rgb, double opacity) {
    return wasm_f32x4_make((rgb>>16)*opacity, ((rgb>>8)&255)*opacity,
                           (rgb&255)*opacity, 0);
}

static inline void wheel_add(unsigned *dst, v128_t ink, double coverage) {
    if (coverage<=0) return;
    v128_t rgb=shade(ink,coverage<1?coverage:1);
    v128_t packed=wasm_i16x8_narrow_i32x4(rgb,rgb);
    packed=wasm_u8x16_narrow_i16x8(packed,packed);
    packed=wasm_u8x16_add_sat(wasm_v128_load32_zero(dst),packed);
    wasm_v128_store32_lane(dst,packed,0);
}

// Inverse of rotate(beat) * scale(horizontal,1). Completing the square in
// screen x gives two short spans per row for each elliptical ring.
typedef struct {
    double ux,uy,vx,vy,invScale2,invA,shear;
} WheelLens;

static void wheel_band(const WheelLens *lens, double cx, double cy,
                       double inner, double outer, v128_t ink) {
    // One pixel of transparency around each contour covers the AA fringe
    // under the stage's entire horizontal scale range [0.82,1].
    double outside=(outer+1)*(outer+1);
    double inside=inner>1?(inner-1)*(inner-1):0;
    int first=(int)__builtin_floor(cy-outer-1), last=(int)__builtin_ceil(cy+outer+1);
    if (first<0) first=0;
    if (last>H) last=H;
    for (int y=first;y<last;y++) {
        double dy=y+.5-cy, base=dy*dy*lens->invScale2*lens->invA;
        if (base>=outside) continue;
        double centre=cx-lens->shear*dy-.5;
        double extent=__builtin_sqrt((outside-base)*lens->invA);
        double gap=base<inside?__builtin_sqrt((inside-base)*lens->invA):0;
        int left=(int)__builtin_ceil(centre-extent), right=(int)__builtin_ceil(centre+extent);
        int skip=(int)__builtin_ceil(centre-gap), resume=(int)__builtin_ceil(centre+gap);
        if (left<0) left=0;
        if (right>W) right=W;
        for (int x=left;x<right;x++) {
            if (x>=skip && x<resume) {
                x=resume-1;
                continue;
            }
            double dx=x+.5-cx;
            double u=dx*lens->ux+dy*lens->uy, v=dx*lens->vx+dy*lens->vy;
            double rr=u*u+v*v, radius=__builtin_sqrt(rr);
            double distance=outer-radius;
            if (inner>0 && radius-inner<distance) distance=radius-inner;
            if (distance<=-.7) continue;
            // Convert local contour distance to screen pixels along its
            // normal, including foreshortening at the left and right edges.
            double coverage=1;
            if (distance<.7 && rr>0)
                coverage=.5+distance*__builtin_sqrt(rr/(lens->invScale2*u*u+v*v));
            wheel_add(pixels+y*W+x,ink,coverage);
        }
    }
}

// Walk each spoke along its longer screen axis. The projected width is the
// determinant times local segment length divided by projected length.
static void wheel_stroke(double x0,double y0,double x1,double y1,
                         double width,double scale,const WheelLens *lens,v128_t ink) {
    double dx=x1-x0,dy=y1-y0;
    int horizontal=__builtin_fabs(dx)>=__builtin_fabs(dy);
    double a=horizontal?x0:y0,b=horizontal?x1:y1;
    int first=(int)__builtin_ceil((a<b?a:b)-.5), last=(int)__builtin_ceil((a<b?b:a)-.5);
    int length=horizontal?W:H, extent=horizontal?H:W;
    if (first<0) first=0;
    if (last>length) last=length;
    if (first>=last) return;
    double u=dx*lens->ux+dy*lens->uy, v=dx*lens->vx+dy*lens->vy;
    double projected=width*scale*__builtin_sqrt((u*u+v*v)/(dx*dx+dy*dy));
    double slope=horizontal?dy/dx:dx/dy, normal=1/__builtin_sqrt(1+slope*slope);
    double fringe=.5+.5*projected, span=fringe/normal;
    double centre=(horizontal?y0:x0)+(first+.5-a)*slope-.5;
    for (int t=first;t<last;t++,centre+=slope) {
        int low=(int)__builtin_ceil(centre-span),high=(int)__builtin_ceil(centre+span);
        if (low<0) low=0;
        if (high>extent) high=extent;
        for (int k=low;k<high;k++) {
            int i=horizontal?k*W+t:t*W+k;
            wheel_add(pixels+i,ink,fringe-__builtin_fabs(centre-k)*normal);
        }
    }
}

void wheel(double beat,double flight,double ethereal,double glint,double twist) {
    (void)glint; // The separate lamp profile follows glint.
    const double x=W*.5,y=H*.515,r=W*.30<H*.427?W*.30:H*.427;
    const double lineWidth=__builtin_sqrt(r/125); // Within [.65,2] at 1080p.
    double radius=r*(.86+.13*flight),scale=1-.18*ethereal;
    double c=cosine(-beat*.045),s=sine(-beat*.045);
    double invScale2=1/(scale*scale), invA=1/(c*c*invScale2+s*s);
    WheelLens lens={c/scale,s/scale,-s,c,invScale2,invA,(invScale2-1)*c*s*invA};
    static const struct { double ratio,thickness; unsigned rgb; } rings[]={
        {1,.82,0x6c56ae},{.97,.85,0xf57362},{.93,.72,0xfab88d},
        {.91,.72,0x993481},{.62,.7,0x4a54a5},{.58,.74,0x734283}
    };
    for (int j=0;j<6;j++) {
        double d=radius*rings[j].ratio, half=.5*lineWidth*rings[j].thickness;
        wheel_band(&lens,x,y,d-half,d+half,wheel_ink(rings[j].rgb,.74-.49*ethereal));
    }
    double tilt=(.043+.12*twist)*sine(beat*.23+1);
    // Recur through 48 equal angular increments instead of crossing into JS
    // for the sine and cosine of every spoke.
    const double ca=.9914448613738104,sa=.13052619222005157;
    double cs=1,sn=0;
    for (int k=0;k<48;k++) {
        double old=cs;
        cs=old*ca-sn*sa;
        sn=old*sa+sn*ca;
        double ax=c*scale*cs-s*sn,ay=s*scale*cs+c*sn;
        double bx=-c*scale*sn-s*cs,by=-s*scale*sn+c*cs;
        int wide=k%3==0;
        double opacity=(.60-.37*ethereal)*(wide?1:.55),width=lineWidth*(wide?1:.7);
        v128_t ink=wheel_ink(wide?0xffa569:k%2?0x96477c:0x3f70b1,opacity);
        double lx=x+ax*tilt*r+bx*radius*.615,ly=y+ay*tilt*r+by*radius*.615;
        double mx=x+bx*.97*radius,my=y+by*.97*radius;
        wheel_stroke(x+bx*.35*r,y+by*.35*r,lx,ly,width,scale,&lens,ink);
        wheel_stroke(lx,ly,mx,my,width,scale,&lens,ink);
        wheel_stroke(mx,my,x+radius*(-.061*ax+.922*bx),y+radius*(-.061*ay+.922*by),
                     width,scale,&lens,ink);
        double px=x+bx*.95*radius,py=y+by*.95*radius;
        if (wide) wheel_band(&lens,px,py,0,r*.017,wheel_ink(0xffb758,.84));
        wheel_band(&lens,px,py,0,r*(wide?.010:.007),
                   wheel_ink(wide?0xfff8d6:0xffa997,wide?.84:opacity));
    }
}
#endif
