const inputs = `
struct Params { size:vec2f, time:f32, bass:f32, volume:f32, historyGain:f32, tint:f32, zoom:f32, rotation:f32, warp:f32, decay:f32, alpha:f32, waveR:f32, waveG:f32, waveB:f32, center:f32, outer:vec4f, inner:vec4f, outerRadius:f32, innerRadius:f32, warpTexel:f32, waveYSign:f32 }
@group(0) @binding(0) var<uniform> p:Params;
@group(0) @binding(1) var samp:sampler;
@group(0) @binding(2) var image:texture_2d<f32>;
@group(0) @binding(3) var<storage,read> wave:array<f32>;
`;
const fullscreen =
  inputs +
  `
@vertex fn vertex(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
 let a=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
 return vec4f(a[i],0,1);
}
`;
export const warp =
  inputs +
  `
struct WarpVertex { @builtin(position) position:vec4f, @location(0) uv:vec2f }
@vertex fn vertex(@builtin(vertex_index) vertexIndex:u32)->WarpVertex {
 let corner=array<vec2u,6>(vec2u(0,0),vec2u(1,0),vec2u(0,1),vec2u(1,0),vec2u(0,1),vec2u(1,1));
 let cell=vertexIndex/6u;
 let pos=2.*vec2f(vec2u(cell%32u,cell/32u)+corner[vertexIndex%6u])/vec2f(32,24)-1.;
 let aspect=p.size/max(p.size.x,p.size.y);
 var uv=pos*aspect*.5/p.zoom;
 let f=vec4f(11.68,8.77,10.54,11.49)+vec4f(4,3,3,4)*cos(p.time*vec4f(1.413,1.113,1.233,.933)+vec4f(10,7,3,5));
 uv+=p.warp*.0035*vec2f(sin(p.time*.333+pos.x*f.x-pos.y*f.w)+cos(p.time*.753-pos.x*f.y+pos.y*f.z),cos(p.time*.375-pos.x*f.z-pos.y*f.y)+sin(p.time*.825+pos.x*f.x+pos.y*f.w));
 let angle=p.rotation;
 uv=mat2x2f(cos(angle),sin(angle),-sin(angle),cos(angle))*uv/aspect+.5+p.warpTexel/p.size;
 return WarpVertex(vec4f(pos.x,-pos.y,0,1),uv);
}
@fragment fn fragment(v:WarpVertex)->@location(0) vec4f {
 let previous=textureSample(image,samp,v.uv);
 return vec4f(previous.rgb*p.decay*p.historyGain,previous.a);
}`;
// The native projectM reference draws a horizontal boundary tie on the following raster row.
const waveformRasterY = `
fn waveformRasterY(clipY:f32,height:f32)->f32 {
 let row=(1.-clipY)*height*.5;
 let bias=select(0.,1./(64.*height),abs(row-round(row))<1./256.);
 return clipY-bias;
}`;
export const waves =
  inputs +
  waveformRasterY +
  `
fn samplePoint(i:i32,channel:u32,count:i32)->vec2f {
 let n=clamp(i,0,count-1);
 let val=wave[channel*480u+u32((480-count)/2+n)]*.25+select(.25,-.25,channel==1u);
 return vec2f(-1.1+2.2*f32(n)/f32(count)+cos(1.57)*val,val*sin(1.57));
}
@vertex fn vertex(@builtin(vertex_index) i:u32,@builtin(instance_index) instance:u32)->@builtin(position) vec4f {
 let channel=instance%2u;let iter=instance/2u;
 let n=select(240,80,p.size.x<720.);let k=i32(i/2u);
 var a=samplePoint(k,channel,n);
 if((i%2u)==1u){a=.575*(a+samplePoint(k+1,channel,n))-.075*(samplePoint(k-1,channel,n)+samplePoint(k+2,channel,n));}
 a+=2.*vec2f(f32(iter==1u||iter==2u),f32(iter>=2u))/p.size;
 return vec4f(a.x,waveformRasterY(p.waveYSign*a.y,p.size.y),0,1);
}
@fragment fn fragment()->@location(0) vec4f{
 return vec4f(p.waveR,p.waveG,p.waveB,p.alpha);
}`;
export const borders =
  fullscreen +
  `
@fragment fn fragment(@builtin(position) pixel:vec4f)->@location(0) vec4f{
 let xy=abs(2.*pixel.xy/p.size-1.);let edge=max(xy.x,xy.y);
 if(edge>p.outerRadius){return p.outer;}
 if(edge>p.innerRadius){return p.inner;}
 let centre=max(0.,1.-xy.x/(.05*min(1.,p.size.y/p.size.x))-xy.y/.05);
 return vec4f(0,0,0,p.center*.09375*centre);
}`;
export const display =
  inputs +
  `
struct V { @builtin(position) pos:vec4f, @location(0) uv:vec2f, @location(1) shade:vec3f }
@vertex fn vertex(@builtin(vertex_index) i:u32)->V{
 let uv=vec2f(f32(i%2u),f32(i/2u));
 let n=f32(i);
 let col=.6+.3*sin(p.time*vec3f(.429,.321,.387)+vec3f(3,1,6)+n*vec3f(21,13,9));
 let shade=.5+.5*col/max(col.r,max(col.g,col.b));
 return V(vec4f((uv*2.-1.)*vec2f(1,-1)*(1.+1./p.size),0,1),uv,shade);
}
@fragment fn fragment(v:V)->@location(0) vec4f{return vec4f(textureSample(image,samp,v.uv).rgb*v.shade*p.tint,1);}
`;
