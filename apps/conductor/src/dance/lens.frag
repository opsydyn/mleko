#version 300 es
precision highp float;
in vec2 uv;
out vec4 outPixel;
uniform sampler2D frame;
uniform sampler2D bloom;
uniform sampler2D grain;
uniform vec2 size;
uniform vec4 audio;
uniform vec4 clock;
uniform float layerOpacity;
vec3 linearLight(vec3 rgb){return rgb*rgb*5.;}
vec3 film(vec3 x){
  return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
}
void main(){
  vec2 p=uv-.5;
  vec2 aberration=p*(.0028+.003*audio.y+.006*audio.w);
  vec4 centre=texture(frame,uv);
  // The inward blue offset magnifies the source slightly for every
  // admissible hit/touch value. The centre and outer sample keep their
  // original derivative-based filtering, including sub-texel rounding.
  vec3 c=vec3(texture(frame,uv+aberration).r,centre.g,textureLod(bloom,uv-aberration,0.).b);
  vec3 glow=linearLight(textureLod(frame,uv,2.4).rgb)*.135
    +linearLight(textureLod(bloom,uv,4.0).rgb)*.143
    +linearLight(textureLod(frame,uv,5.7).rgb)*.164;
  float noise=texture(grain,uv*size/256.+vec2(fract(clock.x*17.))).r-.5;
  float lens=1.-1.16*dot(p,p);
  vec3 image=(linearLight(c)+glow)*lens;
  image=pow(film(image*.96),vec3(.4545));
  if(layerOpacity<0.){
    outPixel=vec4(image+.034*noise,1.);
  }else{
    // The field carries coverage for the solid geometry. Bloom and additive
    // strands also need alpha, even where the underlying depth pass is empty.
    float alpha=max(centre.a,max(image.r,max(image.g,image.b)));
    outPixel=vec4(clamp(image+.034*noise*alpha,0.,alpha),alpha)*layerOpacity;
  }
}
