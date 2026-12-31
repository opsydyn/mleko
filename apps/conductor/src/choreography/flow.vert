#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D points, joints;
uniform vec4 layers[8];  // atlas rows, present and preceding beat weights
uniform int activeCount;
uniform bool adaptive, smoothArc;
uniform vec4 clock;   // seconds, beat, aspect, short edge
uniform vec4 music;   // kick, air, touch, bass
uniform vec4 travel;  // morph, morph envelope, swarm flight, abstraction
uniform vec4 design;  // population, spread, twist, folds
uniform float total,pan,direction;
uniform float layerScale;
uniform vec2 voiceOffset;
uniform mat3 variationRotation;
const highp int pass=FLOW_PASS;
out vec4 light;
out vec2 uv;
const float TAU=6.28318530718;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float rnd(float p){
  p=fract(p*.1031);p*=p+33.33;p*=p+p;
  return fract(p);
}
vec3 locate(vec2 rows,int id,out vec3 dye){
  vec4 v=texelFetch(points,ivec2(id%256,id/256+int(rows.x)),0);
  int part=int(v.w)+int(rows.y);
  vec4 x=texelFetch(joints,ivec2(0,part),0);
  vec4 y=texelFetch(joints,ivec2(1,part),0);
  vec4 z=texelFetch(joints,ivec2(2,part),0);
  dye=texelFetch(joints,ivec2(3,part),0).rgb;
  return mat3(x.xyz,y.xyz,z.xyz)*v.xyz+vec3(x.w,y.w,z.w);
}
// Follow a single particle through the moving cast. Every rig uses the
// same surface address. A zero-weight destination cannot change its path.
// Ordered, cumulative mixing preserves the original two-rig sine bend.
vec3 surface(int slot,float lag,float phase,inout float arc,out vec3 dye){
  vec3 p=vec3(0.);
  dye=vec3(0.);
  float sum=0.,squares=0.,pairs=0.;
  for(int i=0;i<8;i++){
    if(i>=activeCount) break;
    vec4 layer=layers[i];
    float weight=mix(layer.z,layer.w,lag);
    if(pass==3 && !adaptive) weight=i==0 ? 1.-phase : phase;
    if(weight<=0.) continue;
    vec3 ink;
    vec3 point=locate(layer.xy,slot,ink);
    if(pass==3 && smoothArc) pairs+=weight*(squares+weight*sum);
    sum+=weight;
    squares+=weight*weight;
    float q=weight/sum;
    if(pass!=2 && q<1.) q+=.35*q*(1.-q)*sin(p.y*3.+point.x*3.+clock.x);
    p=mix(p,point,q);
    dye=mix(dye,ink,q);
  }
  if(pass==3 && lag>0.) arc=sqrt(clamp(smoothArc ? 4.*pairs : 2.*(1.-squares),0.,1.));
  return p;
}
// Each member retains its address during launch, free flight and return.
// A rotating spiral with a depth wave gives the flock a near and a far side.
vec3 orbit(float id){
  float t=clock.x,a=TAU*fract(id*.618034+.077);
  float q=(id+.5)/design.x;
  float r=sqrt(q)*(.97+.16*sin(a*3.+t*1.35))+.075;
  a+=t*.65+1.85*q+.26*sin(t*1.9+5.*q)+.06*clock.y;
  float z=.48*sin(a*2.+t+q*7.)+.64*(rnd(id+51.)-.5);
  vec3 p=vec3(r*cos(a),r*sin(a),z);
  p.x*=mix(1.,min(clock.z,2.),.83);
  p.xy=rot(.075*sin(t))*p.xy;
  return p*(.93*design.y+.037*music.x+.082*music.z);
}
// Fold a continuous sheet of light. v runs across the sheet and a follows
// its length. Points and line strips sample exactly the same moving surface.
vec3 silk(float a,float v){
  float t=.48*clock.x+.056*clock.y,f=design.w;
  float phi=a+.26*sin(t+v*2.7)+.21*cos(3.*a-.8*t);
  float w=f*phi+1.75*v+.91*t;
  float lift=.22*sin(2.*phi-t)+.1*cos(3.*phi+t+v);
  float band=.235+.14*sin(t+phi)+.045*music.w+.05*music.z;
  float r=.595+.16*cos(3.*phi+t)+band*cos(w)+.187*v;
  r+=.072*sin(2.*w-2.*t+v*2.)+.026*sin(3.*w+t+v*4.);
  vec3 p=vec3(r*cos(phi),r*sin(phi),lift+band*sin(w)+v*.41);
  p.yz=rot(.43+.42*sin(t*.71))*p.yz;
  p.xy=rot(-.36*t+.33*sin(.47*t)+pan*.14)*p.xy;
  p.x*=mix(1.,min(clock.z,1.92),.67);
  p.z+=.08*sin(4.*phi+2.*t+v*5.);
  p*=.98+.04*music.x;
  return p;
}
vec3 spectrum(float hue){
  vec3 c=.5+.5*cos(TAU*(hue+vec3(.02,.69,.38)));
  return .045+.955*c*c;
}
void main(){
  float t=clock.x,beat=clock.y,aspect=clock.z,shortEdge=clock.w;
  float phase=travel.x,arc=travel.y,fly=travel.z,haze=travel.w;
  float swirl=4.*fly*(1.-fly),heat=max(arc,swirl);
  float count=max(1.,design.x);
  // Short streamlines trace the actual particle path at different points
  // in time. Their tails approach zero as the shape settles on the beat.
  const int stride=TRAIL_STEPS+1;
  float trail=pass==3?float(gl_VertexID%stride)/float(TRAIL_STEPS):0.;
  float idx=pass==3?mod(float(gl_VertexID/stride)*2357.,total):float(gl_VertexID);
  float lag=0.;
  if(pass==3){
    float reach=.22*trail*(.51+.65*rnd(idx+22.));
    if(adaptive){
      lag=trail*(.51+.49*rnd(idx+22.))*arc;
    }else if(arc>0.){
      phase=clamp(phase-reach*arc,0.,1.);
      arc=2.*sqrt(phase*(1.-phase));
    }
    fly=clamp(fly-direction*swirl*reach,0.,1.);
    swirl=4.*fly*(1.-fly);
  }
  float id=floor(idx*count/total);
  float seed=rnd(idx+17.),salt=rnd(idx+817.3);
  uv=vec2(0.);
  vec3 p;
  if(pass==2){
    id=float(gl_InstanceID);
    seed=rnd(id+17.);
    vec3 dye;
    int slot=int((id+.5)*total/count);
    vec3 base=surface(slot,0.,phase,arc,dye);
    vec3 dest=orbit(id);
    p=mix(base,dest,fly);
    p.xy=rot(.64*swirl)*p.xy;
    uv=vec2(float(gl_VertexID%2),float(gl_VertexID/2));
    float size=clamp(2.24/sqrt(count),.045,.44)*(.36+.83*seed+.49*seed*seed);
    size*=smoothstep(.07,.77,fly)*(1.+.14*music.x+.25*music.z);
    // Rotate the swarm centre before expanding the camera-facing quad.
    p=variationRotation*p;
    vec2 quad=uv-.5;
    quad.x*=.78+.22*sin(t*2.4+id);
    p.xy+=rot(.44*sin(id*2.4+t*2.)+.64*swirl)*quad*size;
    light=vec4(mix(vec3(1.),spectrum(seed*.56+.05*t),haze*.7),
               smoothstep(.10,.71,fly)*(1.-.95*smoothstep(.35,1.,haze)));
  }else if(pass==1){
    float a=idx/320.*TAU;
    float v=(float(gl_InstanceID)+.5)/176.*2.-1.;
    p=silk(a,v);
    float band=cos(4.*a+v*5.+t);
    float thread=pow(.5+.5*cos(v*19.+sin(a*3.-t)*3.),5.);
    float flux=pow(.5+.5*band,2.);
    float amount=pow(haze,1.28)+.053*heat;
    vec3 c=spectrum(.56+.18*sin(a*2.+t)+v*.32+.053*t+.12*music.z);
    c+=.11*flux+.23*thread;
    float intensity=(.033+.095*flux+.109*thread)*amount*(.6+.4*cos(1.47*v));
    intensity*=clamp(shortEdge/640.,.55,1.65);
    light=vec4(c*intensity,.25*intensity);
  }else{
    vec3 ink;
    p=surface(int(idx),lag,phase,arc,ink);
    if(arc>0.){
      float theta=TAU*design.z*arc*(.43+.28*p.z+.15*p.y);
      p.xy=rot(theta)*p.xy;
      p+=arc*vec3(.21*sin(4.*p.y+t),.15*cos(4.*p.x-t),.34*cos(3.*p.y+t));
    }
    vec3 base=p;
    if(fly>0.){
      p=mix(p,orbit(id),fly);
      p.xy=rot(swirl*.64)*p.xy;
      float radius=(.025+.29*seed*seed)*fly;
      p+=radius*vec3(cos(salt*TAU+t),sin(salt*TAU+t),2.*seed-1.);
    }
    // A coherent curl first liquefies the actual model. Individual strands
    // then peel off and join the same sheet as the fine contour lines.
    float fold=smoothstep(.19+.45*seed,.90+.10*seed,haze);
    vec3 curl=sin(p.yzx*4.1+t+1.4*cos(p.zxy*3.3-t));
    p+=curl*(.26*haze+.058*arc+.052*swirl);
    float v=2.*salt-1.;
    if(fold>0.){
      vec3 sheet=silk(TAU*fract(idx*.75487766),v);
      p=mix(p,sheet+.085*base,fold);
    }
    // Keep the dynamic phase small. At large particle IDs adding time to
    // the raw phase would round sub-frame changes to 1/16 radian steps.
    vec3 seedPhase=vec3(13.1,17.4,11.3)*idx;
    if(smoothArc) seedPhase=mod(seedPhase,TAU);
    p+=(.02+.048*seed)*haze*sin(seedPhase+t+base.yzx);
    p.xy+=music.z*.046*vec2(pan,1.)*sin(vec2(5.,6.)*p.yx+t);
    float hue=.51+.18*sin(base.x*2.-t)+base.y*.18+v*.11+.044*t+.09*music.z;
    vec3 dye=sqrt(max(vec3(.0),ink));
    vec3 c=mix(.81*dye+.19,spectrum(hue),.32+.54*haze);
    float spark=pow(seed,23.);
    float proximity=.57+.43*clamp(p.z+.51,0.,1.);
    float energy=max(smoothstep(0.,.58,haze),max(smoothstep(0.,.55,arc),smoothstep(0.,.42,fly)));
    float fade=1.-.78*fly*fly*(1.-haze);
    float gain=(.122+.234*seed+.42*spark)*proximity*energy*fade*(1.-.45*haze*haze);
    float diameter=1.65+1.6*salt+spark*3.4+.68*music.x;
    gl_PointSize=clamp(diameter*shortEdge*layerScale/630.,1.,14.);
    light=vec4((c+.25*spark)*gain,.51*gain);
    if(pass==3){
      float trace=pow(1.-trail,1.6)*heat*(1.-haze)*(.012+.048*seed*seed);
      light=vec4(c*trace*clamp(shortEdge/640.,.55,1.65),trace*.35);
    }
  }
  if(pass!=2)p=variationRotation*p;
  float depth=max(.72,4.92-p.z);
  gl_Position=vec4(p.x*4.02*min(1.,aspect)/aspect,p.y*4.02*min(1.,aspect),depth*1.012-.46,depth);
  gl_Position.xy=gl_Position.xy*layerScale+voiceOffset*gl_Position.w;
}
