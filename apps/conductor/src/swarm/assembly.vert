#version 300 es
precision highp float;
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 aux;
layout(location=3) in vec4 fromPosition;
layout(location=4) in vec4 fromNormal;
layout(location=5) in vec4 toPosition;
layout(location=6) in vec4 toNormal;
uniform mat4 bones[19];
uniform highp sampler2D joints;
out vec4 coat;
vec3 transformPart(int id, out vec3 norm, out vec3 center){
  vec4 a=texelFetch(joints,ivec2(0,id),0);
  vec4 b=texelFetch(joints,ivec2(1,id),0);
  vec4 c=texelFetch(joints,ivec2(2,id),0);
  coat=texelFetch(joints,ivec2(3,id),0);
  center=vec3(a.w,b.w,c.w);
  // Cofactor matrix keeps nonuniformly scaled surfaces lit correctly.
  norm=mat3(cross(b.xyz,c.xyz),cross(c.xyz,a.xyz),cross(a.xyz,b.xyz))*normal;
  if(dot(norm,norm)<1e-22)norm=vec3(0.,0.,1.);
  return mat3(a.xyz,b.xyz,c.xyz)*point+center;
}
uniform vec4 audio; // beat, kick, air, touch
uniform vec2 mist;
uniform vec4 timing; // seconds, sample position, progress, flight
uniform vec4 recipe; // actor, movement, shape, spacing
uniform vec4 scene; // source shape, target shape, camera aspect, framing
uniform float layerScale;
uniform vec2 voiceOffset;
uniform mat3 variationRotation;
uniform vec4 group; // substrate / population / solo, incoming, population size, opposite size
out vec3 local;
out vec3 world;
out vec3 n;
out vec3 shell;
out vec4 light;
flat out int material;
const float tau=6.283185307;
mat2 turn(float t){float c=cos(t),s=sin(t);return mat2(c,s,-s,c);}
float rnd(float x){return fract(sin(x*43.2784+1.79)*4061.6);}
vec3 orient(vec3 p,float shape,float t){
  float yaw=shape==1.?t*.58:(shape==4.?.86*t:-.18+.41*sin(.87*t+.38));
  float pitch=shape==1.?-.26:shape==3.?.52+.34*cos(t):.086*sin(t*.71);
  p.xz=turn(yaw)*p.xz;
  p.yz=turn(pitch)*p.yz;
  p.xy=turn(.037*cos(t*.49))*p.xy;
  return p;
}
void main(){
  float t=timing.x,beat=audio.x,kick=audio.y,f=timing.z,flight=timing.w;
  float actor=recipe.x,shape=recipe.z,aspect=scene.z;
  float id=float(gl_InstanceID);
  float seed=rnd(id+17.);
  float phi=seed*tau;
  float hero=step(1.5,group.x);
  float pulse=1.+.026*kick+.012*audio.w;
  float magnify=scene.w*(1.+.035*sin(.71*t)-.15*flight);
  material=int(aux.x);
  local=point;
  vec3 p;
  coat=vec4(0.);
  if(group.x>2.5){
    // 3 is a solo on stage. 4 is the live thumbnail pass used only for
    // distant copies. Both resolve the same hierarchy and materials.
    vec3 hub=vec3(0.);
    n=normal;
    if(actor==3.)p=transformPart(int(aux.y),n,hub);
    else if(actor==0.){
      mat4 joint=bones[int(aux.y)];
      p=((joint*vec4(point,1.)).xyz-vec3(0.,1.62,0.))*.53;
      n=mat3(joint)*normal;
    }else if(actor==1.){
      float a=(.4+.55*sin(tau*recipe.y*beat)+.14*kick)*aux.y;
      p=point;
      if(material>=10){p.xz=turn(a)*p.xz;n.xz=turn(a)*n.xz;}
    }else{
      p=point*1.72;
      p.xz=turn(beat*recipe.y)*p.xz;
      n.xz=turn(beat*recipe.y)*n.xz;
    }
    light=vec4(1.,.51,1.,1.);
    shell=vec3(0.,0.,1.);
    if(group.x>3.5){
      world=p;
      gl_Position=vec4(p.xy*.84,-p.z*.28,1.);
      return;
    }
    if(mist.x>0.||mist.y!=0.){
      float angle=tau*mist.y*(.43+.28*p.z+.15*p.y);
      p.xy=turn(angle)*p.xy;n.xy=turn(angle)*n.xy;
      p+=.26*mist.x*sin(p.yzx*4.1+t+1.4*cos(p.zxy*3.3-t));
    }
    float show=group.y<.5?1.-smoothstep(.24,.57,f):smoothstep(.43,.76,f);
    float rand=rnd(aux.y+1.);
    p+=flight*flight*(hub*.58+.57*vec3(sin(rand*tau),cos(rand*tau),rand-.5));
    float rot=(group.y<.5?1.:-1.)*flight*flight*(.24+rand);
    p.xy=turn(rot)*p.xy;n.xy=turn(rot)*n.xy;
    p=variationRotation*p;
    n=variationRotation*n;
    p*=show;
    world=p;
    float z=max(.72,4.92-p.z);
    gl_Position=vec4(p.x*4.02*min(1.,aspect)/aspect,p.y*4.02*min(1.,aspect),z*1.012-.46,z);
    gl_Position.xy=gl_Position.xy*layerScale+voiceOffset*gl_Position.w;
    return;
  }
  if(recipe.x==3. && shape==4.)magnify*=.85;
  if(group.x<.5){
    float life=1.-smoothstep(.0,.54,flight);
    p=orient(point,shape,t)*pulse*life;
    n=orient(normal,shape,t);
    light=vec4(aux,life,0.);
    shell=n;
  }else{
    float exchange=smoothstep(.22,.78,f);
    float swap=.37+.26*rnd(id*.185+4.);
    float weight=group.y<.5 ? 1.-smoothstep(swap-.08,swap+.02,f) : smoothstep(swap-.02,swap+.08,f);
    if(id+4.>=group.w && hero<.5)weight*=group.y<.5?1.-exchange:exchange;
    if(weight<.003){gl_Position=vec4(-5.,0.,0.,1.);return;}
    vec3 a=orient(fromPosition.xyz,scene.x,t);
    vec3 b=orient(toPosition.xyz,scene.y,t);
    vec3 A=orient(fromNormal.xyz,scene.x,t);
    vec3 B=orient(toNormal.xyz,scene.y,t);
    shell=normalize(mix(A,B,exchange)+vec3(0.,0.,.0001));
    float ao=mix(fromPosition.w,toPosition.w,exchange);
    vec3 center=mix(a,b,exchange)*pulse;
    float drift=sin(beat*3.14159-id*.035+center.y*5.);
    float tilt=sin(.7*t+phi);
    float size=recipe.w*mix(.94,1.11,seed);
    float pluck=audio.w*exp(-3.2*abs(.41*center.x-timing.y));
    center+=shell*(.016+.009*drift+.047*pluck+.013*seed*kick);
    if(hero>.5){
      // A few of the actual members peel off to either side. Increase the
      // level of detail on these close passes and let the pads push them.
      float pair=floor(id*.5);
      float side=mod(id,2.)<.5?-1.:1.;
      float lon=.62*sin(.71*t+pair*2.7+side*.8);
      float track=pair==0.?-.32*side:.57*side;
      float radius=(pair==0.?1.47:1.87)+.19*tilt;
      center=vec3(side*radius,track+.206*sin(.93*t+phi),lon+.054);
      center.x*=min(1.09,max(.73,aspect*.57));
      if(aspect<1.24){center.x*=.86;center.y+=sign(track)*.62;}
      center.z+=pluck*.35;
      shell=normalize(vec3(side*.32,.22,1.));
      size=(pair==0.?.74:.33)*(.91+.20*tilt+.29*pluck+.12*kick);
      ao=1.;
    }
    // Spin off the surface in an outward vortex, then follow the target.
    vec3 radial=normalize(center+vec3(cos(phi),sin(phi),rnd(id)-.18)*.9+vec3(0.,0.,.07));
    float reach=.31+1.54*seed*seed;
    center+=radial*reach*flight;
    center.z+=flight*(.22+.61*rnd(id*3.));
    center.xy=turn(flight*(.27+.89*seed))*center.xy;
    size*=weight*(1.+flight*(.53+.66*seed)+.16*pluck);
    float roll=.14*tilt+.093*drift+(seed-.5)*flight*6.;
    float yaw=.40*shell.x+.21*tilt+flight*seed*3.;
    n=normal;
    vec3 q=point;
    if(actor==3.){
      if(hero>.5){
        vec3 hub;
        q=transformPart(int(aux.y),n,hub)*.48;
      }else yaw*=.3;
    }else if(actor==0.){
      mat4 joint=bones[int(aux.y)];
      q=((joint*vec4(point,1.)).xyz-vec3(0.,1.6,0.))*.318;
      n=mat3(joint)*normal;
      if(mod(id,2.)<.5){q.x*=-1.;n.x*=-1.;}
      roll+=.035*kick;
    }else if(actor==1.){
      if(material>=10){
        float open=.4+.53*sin(tau*recipe.y*beat+phi+center.y*3.)+.14*kick;
        q.xz=turn(open*aux.y)*q.xz;
        n.xz=turn(open*aux.y)*n.xz;
      }
      q*=.58;
      roll+=1.17*tilt+seed*.8;
      yaw+=shell.x*.24;
    }else{
      yaw+=phi+beat*recipe.y;
      roll+=phi-.43*recipe.y*beat;
      q.yz=turn(.71*phi+.42*beat*recipe.y)*q.yz;
      n.yz=turn(.71*phi+.42*beat*recipe.y)*n.yz;
    }
    q.xz=turn(yaw)*q.xz;
    n.xz=turn(yaw)*n.xz;
    q.xy=turn(roll)*q.xy;
    n.xy=turn(roll)*n.xy;
    p=center+q*size;
    light=vec4(mix(ao,1.,flight),seed,weight,hero);
  }
  world=p;
  float z=max(.72,4.92-p.z);
  gl_Position=vec4(p.x*magnify/aspect,p.y*magnify,z*1.012-.46,z);
  gl_Position.xy*=layerScale;
}
