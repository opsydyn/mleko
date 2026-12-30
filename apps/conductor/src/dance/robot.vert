#version 300 es
precision highp float;
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 index;
uniform mat4 bones[19];
uniform vec4 figure;
uniform vec4 camera; // azimuth, camera distance, target height, vertical focal length
uniform vec4 audio;  // beat position, kick, high frequencies, pluck intensity
uniform float aspect;
out vec3 local;
out vec3 n;
out vec3 view;
out vec3 coord;
flat out int material;
flat out int segment;

mat2 rotate(float a){return mat2(cos(a),-sin(a),sin(a),cos(a));}
void main() {
  segment=int(index.y);
  material=int(index.x);
  mat4 part=bones[segment];
  vec3 p=point;
  // The driver pushes in and out of its suspension on a kick.
  if(segment==1 && p.z>.343 && length(p.xy-vec2(0.,.509))<.171)
      p.z+=.023*audio.y+.018*audio.w;
  vec3 world=(part*vec4(p,1.)).xyz;
  n=mat3(part)*normal;
  world.xz=rotate(figure.z)*world.xz+figure.xy;
  world.xz=rotate(camera.x)*world.xz;
  n.xz=rotate(camera.x+figure.z)*n.xz;
  coord=world;
  local=p;
  view=vec3(0.,camera.z,camera.y)-world;
  float d=view.z;
  gl_Position=vec4(world.x*camera.w/aspect,(world.y-camera.z)*camera.w,d*1.012-.46,d);
}
