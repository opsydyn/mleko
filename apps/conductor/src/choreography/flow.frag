#version 300 es
precision highp float;
in vec4 light;
in vec2 uv;
const highp int pass=FLOW_PASS;
uniform sampler2D members;
uniform mat3 variationColour;
out vec4 colour;
void main(){
  if(pass==2){
    vec4 sprite=texture(members,uv);
    if(sprite.a<.12)discard;
    colour=vec4(light.rgb*sprite.rgb/max(.45,sprite.a),light.a*sprite.a);
  }else if(pass==1||pass==3)colour=light;
  else{
    vec2 delta=gl_PointCoord-.5;
    float r=dot(delta,delta);
    if(r>.25)discard;
    colour=light*exp(-19.*r);
  }
  colour.rgb=max(vec3(0.),variationColour*colour.rgb);
}
