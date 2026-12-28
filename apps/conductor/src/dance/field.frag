#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 outPixel;
uniform sampler2D bodies;
uniform sampler2D depth;
uniform bool depthEmpty;
uniform sampler2D previous;
uniform sampler2D clouds;
uniform sampler2D grain;
uniform float haze;
#ifdef MILK_LAYER
flat in vec4 globalFlow;
#endif
uniform vec4 brush; // centre relative to stage, pressure, lateral drag
uniform vec3 hot;
uniform vec3 cold;
uniform vec4 audio;
uniform vec4 clock; // seconds, delta in 30fps frames, feedback, scene
uniform vec4 play; // horizontal impulse origin, strength, roll, transition
uniform vec2 size;
uniform vec4 footing[3]; // sole centre x,y in stage space, screen scale, visibility
float sat(float v){return clamp(v,0.,1.);}
float sq(float v){return v*v;}
mat2 rot(float a){return mat2(cos(a),-sin(a),sin(a),cos(a));}
vec2 noise(vec2 p){return texture(clouds,p).rg-.5;}
vec3 decode(vec3 rgb){return 5.*rgb*rgb;}
float eyeDepth(vec2 p){return .23/(1.006-textureLod(depth,p,0.).x);}
float contact(vec2 p){
  float d=eyeDepth(p);
  float occlusion=0.;
  vec2 dir=vec2(1.,.34);
  for(int j=0;j<8;j++){
    float a=float(j)+1.;
    dir=mat2(-.738,.675,-.675,-.738)*dir;
    float dz=d-eyeDepth(p+dir*(.00085+.00031*a*a)*vec2(size.y/size.x,1.));
    occlusion+=smoothstep(.006,.066,dz)*(1.-smoothstep(.15,.59,dz));
  }
  return 1.-occlusion*.089;
}
void main() {
  float t=clock.x;
  float beat=audio.x;
  float bass=audio.y,air=audio.z,pluck=audio.w;
  float melt=play.w;
  float a=size.x/size.y;
  vec2 aspect=vec2(a,1.);
  vec2 p=(uv-.5)*aspect;
  // Backtrace through a local vortex before sampling the current frame
  // and its history. Dragging pulls both the solid image and the dye.
  if(brush.z>0.){
    vec2 delta=p-brush.xy*aspect;
    float pressure=brush.z*exp(-dot(delta,delta)*14.);
    vec2 bent=rot(pressure*(.85+1.23*brush.w))*delta*(1.-.41*pressure);
    p+=bent-delta-vec2(.121*brush.w,.013)*pressure;
  }
#ifdef MILK_LAYER
  p=mat2(globalFlow.x,-globalFlow.y,globalFlow.y,globalFlow.x)*p;
#else
  p=rot(play.z)*p;
#endif
  vec2 origin=vec2(play.x,.015);
  vec2 diff=p-origin;
  float pluckWave=0.;
  if(play.y!=0.){
    float span=length(diff);
    pluckWave=play.y*exp(-3.1*span)*sin(38.*span-t*13.);
  }
#ifdef MILK_LAYER
  // On a fresh frame, or with trails switched off, neither history nor
  // the curl reaches the composite. Keep brush, plucks and contact light.
  if(clock.z==0. && haze>=0.){
    vec2 lookup=(p+diff*pluckWave*.037)/aspect+.5;
    vec4 robot=texture(bodies,lookup);
    vec3 paint=decode(robot.rgb);
    if(!depthEmpty && robot.a>.001) paint*=contact(lookup);
    outPixel=vec4(sqrt(clamp(paint*.2,0.,1.)),robot.a);
    return;
  }
#endif
  vec2 b=p;
  b.y-=.042;
  float r=length(b);
#ifndef MILK_LAYER
  float angle=atan(b.y,b.x);
#endif
  float scale=1.+.026*bass;
  // Ease horizontal velocity to zero across the fold. A hard sign()
  // tears the accumulated image apart at the centre.
  float side=2.*smoothstep(-.123,.123,p.x)-1.;
  float cue=clock.w;
  bool petals=cue==1., eclipse=cue==2., tunnel=cue==3.;
  // Fold a low-frequency velocity field around the vertical axis. Smaller
  // eddies carried by that field draw the fine interference lines.
  vec2 q=vec2(abs(b.x),b.y)*scale;
#ifndef MILK_LAYER
  if(petals) {
    // Radial folds turn a single current into an eight-petalled iris.
    float fold=acos(clamp(cos(8.*angle-1.6*t+.38*sin(beat*.8)),-1.,1.))*.125;
    q=r*vec2(cos(fold),sin(fold))*1.6+vec2(-.047*t,0.);
  }
#endif
  vec2 start=q*.41+vec2(.045*t,-.036*t);
#ifdef MILK_LAYER
  // Without a brush, roll preserves length and the mirrored fold can only
  // reduce it. The first 256-square cloud lookup spans at most
  // 256 * .41 * abs(scale) / size.y texels per screen pixel. Use a generous
  // margin for rounding and retain automatic LOD for every warped lookup.
  bool magnified=brush.z<=0. && 256.*.41*abs(scale)<.5*size.y;
  vec2 field=magnified ? textureLod(clouds,start,0.).rg-.5 : noise(start);
#else
  vec2 field=noise(start);
#endif
  vec2 flow=noise(q*.71+field*.62+vec2(-.027*t,.044*t));
  vec2 swirl=noise(q*1.53+flow*.47+field*.44+vec2(.013*t,.04*t));
#ifndef MILK_LAYER
  vec2 river=q+field*.23+flow*.155+swirl*(.072+.035*bass);
  float d=length(river-vec2(.115,.05));
  float arc=atan(river.y,river.x+.01);
  float foil=3.8*d+.66*field.x+swirl.x*.23+.042*sin(arc*6.+t*.74);
  float stripe=sin(foil*13.-t*.72);
  float iris=.5+.5*cos(foil*5.2+t*.34-arc*1.6);
  float wisp=pow(sat(.47+.53*stripe),3.);
  float filament=pow(sat(.5+.5*cos(foil*47.+1.2*swirl.y-t*1.7)),13.);
  float silk=pow(sat(.5+.50*sin(foil*112.+t*1.36)),6.);
  float pool=sat(.49+1.36*field.y+.42*flow.y);
  vec3 dye=mix(cold,hot,smoothstep(.15,.85,iris));
  vec3 wall=vec3(.0019,.0038,.0095)+dye*(.029+.24*wisp+.17*filament+.066*silk)*(.19+pool);
  wall+=mix(cold,hot,pool)*.10*pow(1.-abs(stripe),3.);
  // A luminous aperture and broken concentric caustics.
  float radius=.329+.008*bass+.036*sin(.63*t)+.014*melt;
  if(petals)radius+=.048*sin(8.*angle-1.6*t+.38*sin(beat*.8))+.015*cos(16.*angle-3.2*t);
  float rim=r-radius+.006*flow.y;
  float window=1.-smoothstep(-.02,.18,rim);
  float comb=pow(sat(.5+.5*cos(88.*angle+3.*t)),12.);
  vec3 lamp=mix(hot,cold,smoothstep(-.28,.45,sin(2.*angle+.42*t)));
  wall=mix(wall,wall*.26+.027*lamp,window*.88);
  wall+=lamp*exp(-abs(rim)*23.)*(.54+.5*bass);
  wall+=mix(lamp,vec3(1.,.83,.56),.48)*exp(-abs(rim)*423.)*2.35;
  wall+=lamp*exp(-abs(rim-.012)*560.)*.77;
  wall+=lamp*exp(-abs(rim+.024)*108.)*comb*.68;
  float ray=pow(sat(.5+.5*sin(17.*angle+.43*t+10.*flow.y)),4.);
  wall+=lamp*ray*(.021+.155*bass)*smoothstep(.18,.59,r);
  float flare=pow(sat(1.-abs(b.y+.089+field.y*.062)),23.);
  wall+=mix(cold,hot,iris)*flare*.30;
  if(eclipse){
    // Backlit figures against a total eclipse. Streamers follow a
    // distorted polar coordinate field and embers rise off the rim.
    vec2 polar=vec2(cos(angle),sin(angle));
    float fire=noise(polar*.84+vec2(-.06*t,.016*t)+flow*.17).x;
    float flame=noise(polar*1.72+vec2(.11*t,r*.30)+swirl*.05).y;
    float dist=r-.334-.009*bass+.015*fire;
    float outer=max(0.,dist);
    float plasma=.58+.93*fire+.49*flame;
    float corona=exp(-outer*max(4.,22.-14.*plasma));
    float visible=smoothstep(-.012,.003,dist);
    vec3 glow=mix(vec3(1.,.026,.004),vec3(1.,.46,.021),sat(1.35*plasma-.31));
    vec3 sky=vec3(.001,.001,.005)+cold*.016+wall*.032;
    sky+=glow*corona*(.66+.77*bass)*max(.07,plasma)*(1.+filament*1.32);
    sky+=glow*exp(-abs(dist+.012*flame)*125.)*1.69;
    wall=mix(vec3(.002,.0008,.004)+.031*cold*exp(8.*dist),sky,visible);
    wall+=vec3(1.,.58,.18)*exp(-abs(dist)*376.)*2.9;
    wall+=vec3(1.,.23,.017)*(.24+.44*bass)*exp(-abs(p.y+.12)*22.)*smoothstep(.26,.55,r);
    vec2 cell=p*vec2(57.,24.)-vec2(swirl.y*1.6,3.8*t);
    vec3 spark=textureLod(grain,(floor(cell)+.5)/256.,0.).xyz;
    vec2 point=(fract(cell)-.5-(spark.xy-.5)*.81)*vec2(1.,.7);
    wall+=glow*visible*smoothstep(.78,.97,spark.z)*exp(-720.*dot(point,point))*3.4;
  }
  if(tunnel){
    // A series of receding light gates. Their colour alternates across
    // the stage. Lines are softened by their projected pixel width.
    vec2 gate=rot(.7854+.21*sin(.28*t))*b;
    gate+=.041*swirl*(.16+pluck+.5*melt);
    float rail=max(abs(gate.x),abs(gate.y))+.0005;
    float lane=log(rail)*3.76-beat*.47;
    float lampNo=floor(lane+.5);
    float wire=abs(fract(lane+.5)-.5);
    float fade=smoothstep(.13,.43,r);
    vec3 beam=mix(cold,hot,step(.0,sin(lampNo*2.7+.13)));
    float haze=exp(-wire*7.)*(.46+.47*bass);
    float core=1.-smoothstep(.008,.028+min(.06,fwidth(lane)),wire);
    vec3 tracers=beam*(haze+core*2.)+vec3(.62)*core;
    float fan=pow(sat(.5+.5*cos(angle*44.+.65*t)),18.);
    wall=wall*.125+tracers*fade+beam*fan*.17*fade;
  }
  // A dark lacquered floor picks up the moving lights and reflections.
  float floorMask=1.-smoothstep(-.376,-.211,p.y);
  vec2 rip=noise(vec2(p.x*1.8,p.y*21.-t*.14))+.50*noise(vec2(p.x*6.,p.y*64.));
  float floorX=abs(p.x+rip.x*.045);
  float streak=.038+.25*pow(sat(.5+.5*cos(24.*floorX+6.*flow.y)),6.);
  vec3 floorLight=mix(hot,cold,.5+.48*sin(10.*floorX+.43*t+3.*rip.x))*(.33+rip.y)*streak;
  wall=mix(wall,max(vec3(.002,.003,.008),floorLight)+.038*wall,floorMask);
  if(cue==4.){
    // Sparse aurora in a dark star field leaves dark interstices visible.
    vec3 nebula=mix(hot,cold,sat(.5+.47*sin(3.*angle+1.9*flow.x+t*.37)));
    float halo=r-.405-.052*field.x-.017*bass;
    float plume=pow(sat(.47+.48*cos(foil*8.+angle*4.-t*.31)),4.);
    float line=exp(-abs(halo+.018*swirl.y)*192.);
    float spokes=pow(sat(.5+.48*sin(45.*angle+6.*swirl.y+t*.17)),6.);
    vec3 spark=textureLod(grain,(floor((p+vec2(.007*t,0.))*64.)+.5)/256.,0.).rgb;
    vec2 cell=fract((p+vec2(.007*t,0.))*64.)-.17-spark.xy*.66;
    float stars=exp(-920.*dot(cell,cell))*smoothstep(.72,.91,spark.z);
    wall=vec3(.00035,.00068,.002)+nebula*(.003+.015*wisp+.036*plume+.023*filament)*(.16+pool);
    wall+=nebula*(.22+.26*bass+spokes*.13)*exp(-abs(halo)*19.)*(.46+.47*plume);
    wall+=nebula*(.26+.54*plume)*line;
    wall+=mix(nebula,vec3(1.),.66)*stars*1.72;
    wall*=.14+.86*smoothstep(.19,.42,r);
    wall*=1.-.84*max(haze,0.);
    wall+=nebula*melt*(.045+.25*spokes);
  }
#endif
  // Semi-Lagrangian video feedback. Backtrace through a swirling vector field,
  // then decay the last rendered scene at a rate independent of display FPS.
  vec2 curl=vec2(field.y-flow.y,flow.x-field.x);
  curl.x*=side;
  float wave=.5+.5*sin(.91*t+length(b)*9.+swirl.x*.9);
  float dilation=.012+.014*wave+.036*bass+.08*melt;
  float strength=clock.z*(eclipse?.82:tunnel?.92:cue==4.?.8:1.);
  float delta=clock.y;
#ifdef MILK_LAYER
  vec2 adv=rot(delta*(globalFlow.z+.027*flow.y+.065*melt))*(p*(1.-dilation*delta));
#else
  vec2 adv=rot(delta*(.004*sin(t)+.027*flow.y+.065*melt))*(p*(1.-dilation*delta));
#endif
  adv-=delta*(curl*(.021+.013*air+.082*melt)+diff*pluckWave*.15);
  vec2 addr=adv/aspect+.5;
#ifdef MILK_LAYER
  float history=globalFlow.w;
#else
  float history=pow(strength,max(.06,delta));
#endif
  vec4 old=texture(previous,addr);
  vec3 echo=decode(old.rgb);
  echo=mix(echo,echo.brg,.045*delta+.05*pluck);
  vec2 edgeUV=vec2(.0022+.004*pluck,0.)*delta;
  vec3 prism=vec3(texture(previous,addr+edgeUV).r,old.g,texture(previous,addr-edgeUV).b);
  echo=mix(echo,decode(prism),.62);
  echo*=history*smoothstep(.0,.08,min(min(addr.x,addr.y),min(1.-addr.x,1.-addr.y)));
  // In a combined score only the actors and their own trails contribute.
  // The Milk pass supplies the background and keeps its own history.
#ifdef MILK_LAYER
  vec3 cloud=echo;
#else
  vec3 cloud=max(wall,echo*(.96+.06*wave))+.10*min(wall,echo);
#endif
  // Warp the actual silhouette at accents. The lead remains legible between hits.
  float bend=strength*(.004+.005*air+.095*melt+.024*pluck);
  vec2 shift=(flow+.29*swirl)*bend;
  shift.x*=side;
  vec2 lookup=(p+shift+diff*pluckWave*.037)/aspect+.5;
  vec4 robot=texture(bodies,lookup);
  vec3 paint=decode(robot.rgb);
  if(!depthEmpty && robot.a>.001) paint*=contact(lookup);
#ifndef MILK_LAYER
  if(p.y<-.12){
    for(int i=0;i<3;i++){
      vec4 foot=footing[i];
      if(foot.w<.01)continue;
      vec2 uvf=(p-foot.xy)/foot.z;
      float shadow=exp(-sq(uvf.x*.99)-sq(uvf.y*8.6));
      cloud*=1.-shadow*.83;
      if(uvf.y<.0&&abs(uvf.x)<1.38){
        vec2 ref=vec2(p.x+(.002-.024*uvf.y)*rip.x,2.*foot.y-p.y+rip.y*.016);
        vec4 mirror=texture(bodies,ref/aspect+.5);
        cloud+=decode(mirror.rgb)*exp(uvf.y*2.3)*.37*mirror.a;
      }
    }
  }
#endif
  // The flow pass already premultiplies surface visibility and adds the
  // radiance of particles. Preserve their light over transparent pixels.
  vec3 color=haze<0.?mix(cloud,paint,robot.a):cloud*(1.-robot.a)+paint;
  outPixel=vec4(sqrt(clamp(color*.2,0.,1.)),max(robot.a,old.a*history));
}
