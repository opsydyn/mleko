// The two unpremultiplied RGBA stamps are painted by the stage once. This
// pass draws only the moving eye, after the additive flare and before actors.
#ifndef CARBON_LIVE_EYE_H
#define CARBON_LIVE_EYE_H

static unsigned eye_orb[640*640], eye_iris[320*320];
unsigned *orb(void) { return eye_orb; }
unsigned *iris(void) { return eye_iris; }

// Two 8-bit channels per multiply. Weights sum to 256, so both 16-bit sums
// fit without carrying across channels, even after adding the rounding bias.
static inline unsigned eye_mix(unsigned a,unsigned b,unsigned u,unsigned v) {
    const unsigned mask=0x00ff00ff,bias=0x00800080;
    unsigned rb=(a&mask)*u+(b&mask)*v+bias;
    unsigned ga=((a>>8)&mask)*u+((b>>8)&mask)*v+bias;
    return ((rb>>8)&mask)|(ga&0xff00ff00);
}
static inline unsigned eye_over(unsigned dst,unsigned src,unsigned alpha) {
    return eye_mix(dst,src,256-alpha,alpha);
}
static inline unsigned eye_premultiply(unsigned rgba) {
    unsigned a=rgba>>24;
    return eye_mix(0,rgba|0xff000000,0,a+(a>>7));
}

// Fixed-point inverse texture mapping at pixel centres. Most samples have
// four opaque neighbours. Only the transparent fringes need premultiplication.
static inline unsigned eye_sample(unsigned dst,const unsigned *texture,
                                  int side,int x,int y,unsigned opacity) {
    if ((unsigned)x>=(unsigned)(side-1)*65536 || (unsigned)y>=(unsigned)(side-1)*65536)
        return dst;
    const unsigned *p=texture+(y>>16)*side+(x>>16);
    unsigned a=p[0],b=p[1],c=p[side],d=p[side+1];
    unsigned fx=(x>>8)&255,fy=(y>>8)&255;
    unsigned background=256-opacity;
    if ((a&b&c&d)<0xff000000) {
        if ((a|b|c|d)<0x01000000) return dst;
        a=eye_premultiply(a);b=eye_premultiply(b);
        c=eye_premultiply(c);d=eye_premultiply(d);
    }
    unsigned top=eye_mix(a,b,256-fx,fx),bottom=eye_mix(c,d,256-fx,fx);
    unsigned src=eye_mix(top,bottom,256-fy,fy);
    if (src<0xff000000) {
        unsigned alpha=src>>24;
        background=256-((opacity*(alpha+(alpha>>7))+128)>>8);
    }
    return eye_mix(dst,src,background,opacity)|0xff000000;
}

static unsigned eye_enamel(double v) {
    static const unsigned stops[]={0xff4747bb,0xff55b8ff,0xffd0f8ff,0xff57b6ff,0xff475ed7};
    if (v<=-1) return stops[0];
    if (v>=1) return stops[4];
    double position=2*(v+1);
    int stop=(int)position;
    return eye_over(stops[stop],stops[stop+1],(unsigned)((position-stop)*256+.5));
}

void eye(double beat,double bass,double glint,double ethereal,double flight,double mixValue) {
    const double radius=W*.30<H*.427?W*.30:H*.427;
    const double x=W*.5,y=H*.515;
    const double scale=radius*(.406+.022*bass+.021*glint)/320;
    if (!(scale>0)) return;
    double opacity=1-.81*ethereal;
    if (!(opacity>0)) return;
    unsigned alpha=(unsigned)(256*(opacity<1?opacity:1)+.5);
    double lid=116+19*bass+21*flight;
    double gaze=sine(beat*.26)*27+85*(mixValue-.5);
    double angle=.15*sine(beat*.39);
    double oc=cosine(beat*.105),os=sine(beat*.105);
    double ic=cosine(angle)*320/264,is=sine(angle)*320/264;
    int du=(int)(oc*65536/scale),dv=(int)(-os*65536/scale);
    int iu=(int)(ic*65536/scale),iv=(int)(-is*65536/scale);

    // Invert the monotone cubic x(t) once per column. The lower lid is
    // the upper lid rotated by pi. Its table is read from the opposite end.
    double height[W],normal[W];
    int first=(int)__builtin_floor(x-270*scale-1);
    if (first<0) first=0;
    int last=W-first;
    for (int i=first;i<last;i++) {
        double u=(i+.5-x)/scale,t=(u+264)/528;
        for (int n=0;n<3;n++)
            t-=(t*(501+t*(108-81*t))-264-u)/(501+t*(216-243*t));
        height[i]=4.41*lid*t*(1-t);
        double slope=4.41*lid*(1-2*t)/(501+t*(216-243*t));
        normal[i]=scale/__builtin_sqrt(1+slope*slope);
    }
    // The engraved outer rays extend past the orb's opaque 313-unit disc.
    int top=(int)__builtin_floor(y-351*scale),bottom=(int)__builtin_ceil(y+351*scale);
    if (top<0) top=0;
    if (bottom>H) bottom=H;
    for (int j=top;j<bottom;j++) {
        double v=(j+.5-y)/scale, span2=351*351-v*v;
        if (span2<=0) continue;
        int left=(int)__builtin_floor(x-scale*__builtin_sqrt(span2));
        if (left<0) left=0;
        int right=W-left;
        double u=(left+.5-x)/scale;
        int tx=(int)((319.5+oc*u+os*v)*65536),ty=(int)((319.5+oc*v-os*u)*65536);
        unsigned *row=pixels+j*W;
        for (int i=left;i<right;i++,tx+=du,ty+=dv)
            row[i]=eye_sample(row[i],eye_orb,640,tx,ty,alpha);

        if (__builtin_fabs(v)>1.1025*lid+4) continue;
        unsigned enamel=eye_enamel(v/lid);
        u=(first+.5-x)/scale-gaze;
        tx=(int)((159.5+ic*u+is*v)*65536);
        ty=(int)((159.5+ic*v-is*u)*65536);
        for (int i=first;i<last;i++,tx+=iu,ty+=iv) {
            int k=W-1-i;
            double upper=(height[i]+v)*normal[i],lower=(height[k]-v)*normal[k];
            double distance=upper<lower?upper:lower;
            double edge=.5+2*scale-__builtin_fabs(distance);
            if (distance<0 && edge<=0) continue;
            unsigned color=row[i];
            unsigned fill=distance>=.5?alpha:distance<=-.5?0:(unsigned)(alpha*(.5+distance)+.5);
            if (fill) color=eye_over(color,enamel,fill);
            if (edge>0) color=eye_over(color,0xffc9f8ff,edge>=1?alpha:(unsigned)(alpha*edge+.5));
            if (fill) color=eye_sample(color,eye_iris,320,tx,ty,fill);
            row[i]=color;
        }
    }
}
#endif
