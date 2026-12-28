#version 300 es
precision highp float;
in vec3 n;
in vec3 local;
in vec3 coord;
in vec3 view;
flat in int material;
flat in int segment;
uniform vec4 figure;
uniform vec4 audio;
uniform float backlight;
uniform vec3 hot;
uniform vec3 cold;
uniform sampler2D grain;
out vec4 colour;

float sq(float a){return a*a;}
float saturate(float n){return clamp(n,0.,1.);}
float strip(vec2 uv,vec2 size,float feather){
  vec2 p=abs(uv)-size;
  return 1.-smoothstep(-feather,feather,max(p.x,p.y));
}
vec3 environment(vec3 r,float rough){
  float x=atan(r.x,r.z)+.28*sin(.39*audio.x);
  float y=r.y;
  float b=.018+.24*rough;
  vec3 c=vec3(.014,.019,.032)+max(y,0.)*vec3(.16,.19,.28);
  c+=mix(hot,cold,smoothstep(-1.,1.,r.x))*.22*pow(1.-abs(y),4.);
  c+=vec3(1.,.945,.84)*strip(vec2(x+.95,y-.62),vec2(.73,.215),b)*3.9;
  c+=vec3(.8,.87,1.)*strip(vec2(x-.26,y-.93),vec2(2.2,.045),b)*2.1;
  c+=vec3(1.,.81,.59)*strip(vec2(x-1.6,y-.17),vec2(.14,.37),b)*3.;
  c+=cold*strip(vec2(x-2.18,y-.22),vec2(.39,.68),b)*3.;
  c+=hot*strip(vec2(x+2.42,y-.05),vec2(.45,.76),b)*3.6;
  c+=cold*strip(vec2(x-.24,y+.093),vec2(2.03,.024),b)*1.8;
  c+=hot*strip(vec2(x+.24,y+.61),vec2(2.2,.104),b)*1.56;
  c+=vec3(.68,.77,.98)*strip(vec2(x-.41,y+.77),vec2(.85,.024),b)*1.28;
  return c;
}
void main(){
  vec3 N=normalize(n),V=normalize(view);
  if(dot(N,V)<0.)N=-N;
  float rough=.43, metal=.05;
  vec3 base=vec3(.014,.018,.024);
  bool crew=figure.w!=0.;
  if(material==1){base=crew?vec3(.113,.145,.20):vec3(.84,.80,.69); rough=.29;metal=crew?.8:.14;}
  if(material==2){base=vec3(.62,.67,.73);metal=.94;rough=.22;}
  if(material==3){base=hot*.86+.012;metal=.45;rough=.3;}
  if(material==5){base=vec3(.002,.003,.009);metal=.31;rough=.085;}
  if(material==6){base=vec3(.075,.083,.101);metal=.75;rough=.27;}
  if(material==8){base=vec3(.53,.19,.038);metal=.89;rough=.34;}
  // Local wear stays fixed on a moving panel.
  vec2 uv=local.xy+local.z*vec2(.82,-.67);
  float m=texture(grain,uv*.78).x;
  float rub=texture(grain,uv*vec2(.29,6.)).y;
  float wear=smoothstep(.72,.93,m*.75+rub*.25);
  base*=.98-.27*wear+.08*(m-.5);
  rough+=.18*wear+.07*(rub-.5);
  if(material==1&&segment==2){
    float stripe=step(.024,abs(local.x))*step(abs(local.x),.039)*step(.218,local.y);
    base=mix(base,vec3(.025,.025,.02),stripe);
  }
  float nv=saturate(dot(N,V));
  float fres=pow(1.-nv,4.);
  vec3 R=reflect(-V,N);
  vec3 light=normalize(vec3(-.69+.45*sin(audio.x*.33),.82,.52));
  vec3 warm=normalize(vec3(-.89,.31,-.36));
  vec3 cool=normalize(vec3(.86,.43,-.65));
  float k=saturate(dot(N,light)),l=saturate(dot(N,warm)),r=saturate(dot(N,cool));
  vec3 sky=vec3(.052,.074,.105)+vec3(.16,.18,.23)*max(N.y,0.);
  vec3 illumination=sky+k*vec3(1.02,.92,.79)+hot*(l*1.32+.076)+cold*(r*1.48+.07);
  vec3 f0=mix(vec3(material==5?.075:.053),base,metal);
  vec3 spec=mix(f0,vec3(.86),fres)*(environment(R,rough)*(.87-.4*rough));
  spec+=pow(saturate(dot(R,light)),90.)*vec3(.91,.92,1.)*.95;
  vec3 edge=(hot*sq(l)+cold*sq(r))*(.36+audio.y*.4)*(fres+.12);
  float occlusion=.56+.44*smoothstep(-.12,.15,local.z);
  if(segment==1)occlusion*=1.-.49*smoothstep(.59,.79,local.y);
  if(segment==2)occlusion=1.;
  float foot=.45+.55*smoothstep(.0,.28,coord.y);
  vec3 c=foot*(occlusion*base*(1.-metal*.92)*illumination+spec+edge);
  if(crew)c*=.85;
  if(backlight>0.) {
    // Kill the front lights, keeping copper edge highlights and emitters.
    c=c*(.105+.074*audio.y)+spec*.13;
    c+=vec3(1.,.31,.021)*(1.86*fres+.37*sq(l)+.34*sq(r));
  }
  if(material==4 || material==7){
    vec3 emitter=material==4?mix(hot,vec3(1.,.28,.032),.18):vec3(1.,.88,.62);
    c=emitter*(3.28+1.3*audio.y+1.43*audio.w);
  }
  if(material==5&&segment==2){
    float i=length(vec2(abs(local.x)-.133,local.y-.037));
    c+=hot*(.134+.18*audio.w)*exp(-17.*abs(i-.056));
  }
  colour=vec4(sqrt(clamp(c*.2,0.,1.)),1.);
}
