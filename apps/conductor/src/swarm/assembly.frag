#version 300 es
precision highp float;
in vec3 local;
in vec4 coat;
uniform sampler2D miniature;
uniform vec2 mist;
uniform mat3 variationColour;
uniform float opacity;
in vec3 world;
in vec3 n;
in vec3 shell;
in vec4 light;
flat in int material;
uniform vec4 recipe;
uniform vec4 group;
uniform vec4 audio;
uniform vec4 timing;
uniform vec3 ink;
uniform vec3 edge;
out vec4 colour;
float sat(float v){return clamp(v,0.,1.);}
float shine(float x,float a){return pow(sat(x),a);}
vec3 studio(vec3 r){
  float t=timing.x;
  vec3 sky=vec3(.024,.028,.052)+edge*shine(r.y,.82)*.32;
  sky+=ink*(.16+1.3*shine(-r.x,3.))+edge*.86*shine(r.x,3.);
  sky+=vec3(.99,.88,.71)*shine(1.-abs(r.y-.6-.24*r.x),19.)*3.7;
  sky+=edge*shine(1.-abs(r.y+.44-.14*sin(t)),28.)*3.;
  sky+=vec3(.68,.89,1.)*shine(1.-abs(r.x+.46+.17*sin(t*.67)),16.)*1.7;
  sky+=vec3(.87,.98,1.)*shine(1.-abs(r.y-r.x*.48+.03),48.)*1.76;
  return sky;
}
vec3 wing(float seed){
  vec2 v=vec2(abs(local.x),local.y);
  float a=atan(v.y,v.x);
  float upper=step(10.5,float(material));
  float p=upper>.5?(a-.047)/1.53:(a+1.38)/1.50;
  float border=pow(max(.002,sin(3.14159265*sat(p))),upper>.5?.52:.55);
  border*=upper>.5?.97*(.96+.15*cos(4.*a-2.)):.72*(1.+.065*sin(18.*a));
  float radius=length(v-vec2(.055,0.));
  float r=sat(radius/max(.05,border));
  float veins=sin(a*16.+sin(4.*r)*.4);
  float line=smoothstep(.08,.26,abs(veins))*.77+.23;
  vec3 hue=.55+.45*cos(vec3(.4,2.1,4.3)+1.2*timing.x+seed*3.+r*3.+a);
  vec3 pigment=mix(ink,edge,sat(.23+.53*hue.g+.37*upper-.44*r));
  vec3 c=pigment*(.28+1.12*hue)*line*(.79+.41*sin(11.*r-a*3.));
  c=mix(c,vec3(.002,.006,.02),smoothstep(.75,.85,r));
  c+=mix(ink,vec3(.81,1.,1.),.66)*shine(1.-abs(r-.868),31.)*shine(.5+.5*cos(a*32.),3.)*1.5;
  float eye=length((v-vec2(.429,-.261))*vec2(1.,1.34));
  c+=ink*shine(1.-abs(eye-.104),106.)*2.;
  c*=.14+.86*smoothstep(.063,.091,eye);
  c+=vec3(.93,.65,.25)*shine(1.-abs(eye-.055),94.)*1.45;
  c+=edge*shine(r,26.)*.45;
  return c;
}
void main(){
  vec3 N=normalize(n),V=normalize(vec3(0.,0.,4.92)-world);
  if(dot(N,V)<0.)N=-N;
  vec3 R=reflect(-V,N);
  float t=timing.x;
  vec3 L=normalize(vec3(-.69+.38*sin(.64*t),.96,.68));
  float key=sat(dot(N,L));
  float fres=shine(1.-dot(N,V),3.);
  vec3 spec=studio(R);
  vec3 c;
  float shape=recipe.z;
  if(group.x<.5){
    // Recessed polished structure. The skull keeps deep sockets and a dark
    // nasal cavity between its small, independently animated members.
    c=(.043+key*.215)*ink+spec*.092+edge*.23*fres;
    if(shape==0.){
      c*=.59*pow(sat(light.x),2.3);
      float pupil=length(vec2(abs(local.x)-.33,local.y-.081));
      c+=vec3(.97,.28,.013)*(shine(1.-pupil,44.)*4.+shine(1.-abs(pupil-.103),97.)*.85)*step(.15,local.z);
    }
    if(shape==1.){
      vec2 st=min(light.xy,1.-light.xy);
      float mirror=smoothstep(.0,.09,min(st.x,st.y));
      float flash=shine(dot(R,normalize(vec3(.66,.62,1.))),120.);
      c=(spec*.182+vec3(.76,.91,1.)*flash*4.)*(.06+.94*mirror);
    }
    c*=light.z;
  }else{
    float seed=light.y;
    float daylight=sat(dot(normalize(shell),L));
    float rim=shine(1.-sat(dot(normalize(shell),V)),2.);
    float surface=.12+.83*daylight+.42*rim+.1*audio.y;
    float gloss=shine(dot(reflect(-V,normalize(shell)),L),36.);
    surface+=gloss*2.1;
    surface=mix(surface,1.,max(light.w,timing.w));
    if(recipe.x==3.){
      if(group.x==1.){
        vec4 im=texture(miniature,local.xy+.5);
        if(im.a<.32)discard;
        c=5.*pow(im.rgb/max(.56,im.a),vec3(2.));
      }else{
        vec3 base=coat.rgb;
        float nv=sat(dot(N,V));
        float fillLight=sat(dot(N,normalize(vec3(.86,-.23,.38))));
        vec3 lit=vec3(.11,.138,.18)+vec3(1.,.95,.86)*key+edge*fillLight*.72;
        vec3 back=(edge*shine(N.x,4.)+ink*shine(-N.x,3.))*(.46+.33*audio.y);
        float glint=shine(dot(R,L),72.);
        if(material==0)c=base*lit+spec*(.08+.36*fres)+back*.32+glint;
        if(material==1)c=base*(.098*lit+.68*spec)+spec*(.085+.43*fres)+1.2*glint;
        if(material==2){
          vec3 rainbow=.5+.5*cos(vec3(.4,2.1,4.8)+nv*5.7+world.y*3.+t*.37);
          c=base*(.34+.72*lit)*(.32+rainbow)+spec*(.18+fres*.33)+back*.54;
          c+=rainbow*(.063+1.12*fres)+glint*.76;
        }
        if(material==3)c=base*(1.72+.35*key)+.081*spec;
        if(material==4)c=base*lit+.014*spec;
        // Keep the black level in a high-gain feedback scene. The
        // narrow reflected strips and luminous details carry the highlights.
        c=pow(max(c,vec3(0.)),vec3(1.48))*.32 + base*coat.a*.45 + .032*back;
      }
    }else if(recipe.x==0.){
      vec3 enamel=mix(vec3(.97,.87,.69),ink,.44);
      if(material==1)c=enamel*(.19+.88*key)+spec*.125;
      else if(material==2||material==8)c=spec*(material==2?vec3(.85):.67*ink);
      else if(material==3)c=ink*(.36+.85*key)+spec*.21;
      else if(material==4||material==7)c=mix(ink,vec3(1.,.94,.67),material==7?.77:.24)*(2.+audio.y);
      else c=spec*(material==5?.027:.074)+vec3(.005);
      c+=edge*.37*fres;
      if(material==1||material==3)c+=ink*shine(-N.x,4.)*.4;
    }else if(recipe.x==1.){
      c=material>=10?wing(seed)*(1.12+.46*key)+spec*.13*fres:vec3(.006,.018,.02)+ink*key*.53;
      c+=edge*.15*fres;
    }else{
      vec3 spectrum=.5+.5*cos(vec3(.4,2.3,4.)+R.x*5.+R.y*3.+seed*4.);
      float crystal=.34+.66*abs(R.x*R.z*2.);
      float stripe=shine(1.-abs(R.z+.22*R.y+.14),32.);
      c=mix(ink*ink,edge*edge,.51*spectrum.b)*(.04+.25*key+spec*spec*.53)*crystal;
      c+=vec3(.3,.88,1.)*stripe*1.74;
      c+=spec*spectrum*.18+ink*shine(abs(dot(R,L)),16.)*2.;
      c+=fres*edge*.36;
    }
    c*=surface*pow(sat(light.x),1.83);
    c+=rim*edge*.19*light.x;
  }
  if(mist.x>.1){
    float iridescence=smoothstep(.1,.75,mist.x);
    float bands=.5+.5*cos(31.*world.y+10.*sin(4.*world.x+t)+2.*t);
    vec3 caustic=.5+.5*cos(vec3(.32,2.4,4.1)+world.y*5.2+.65*t+N.x);
    c=mix(c,c*.18+caustic*(2.5*fres+.12+.85*pow(bands,7.)),iridescence);
  }
  // Miniatures acquire the same hue once, in the swarm fragment pass.
  if(group.x<3.5)c=variationColour*c;
  colour=vec4(sqrt(clamp(c*.2,0.,1.)*opacity),opacity);
}
