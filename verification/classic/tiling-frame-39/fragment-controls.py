"""Add reversible measurement hooks to a disposable Mleko checkout from either side of this correction."""
from pathlib import Path
import sys

def insert(text, marker, replacement):
    if text.count(marker) != 1:
        raise ValueError("Unexpected source at " + marker)
    return text.replace(marker, replacement)

repo = Path(sys.argv[1])
renderer = repo / "packages/mleko/src/legacy-gpu.ts"
runtime = repo / "packages/mleko/src/legacy.ts"
shader = renderer.read_text()
source = runtime.read_text()
fragment_helpers = r'''
  const probeClick=kind==="warp" && body.includes("var m_crisp:vec3f") && body.includes("var m_h1:vec2f");
  const nativeSample="m_uv - dot(vec3f(m_ret1 . yx,0.),vec3f(0.32,0.49,0.29)) * .4 * ( sin ( m_h1 ) )";
  if(probeClick)body=body.replace("var m_crisp:", "var qsample="+nativeSample+` ; let lumin=dot(vec3f(m_ret1 . yx,0.),vec3f(.32,.49,.29))*.4;let sine=sin(m_h1);
   if (chosen && which==7u){qsample=fma(vec2f(-lumin),sine,m_uv);}
   if (chosen && which==8u){qsample=m_uv-(lumin*sine)*data[probeBase+11u];}
   if (chosen && which==9u){qsample=m_uv-(sine*.4)*dot(vec3f(m_ret1.yx,0.),vec3f(.32,.49,.29));}
   if(chosen && (which==4u||which==5u)){qsample.x=data[probeBase+8u];}
   if(chosen && (which==4u||which==6u)){qsample.y=data[probeBase+9u];}
   var m_crisp:`).replace("sampleMain ( "+nativeSample+" )","sampleMain(qsample)");
  const beforeWarp=probeClick?`let probeBase=arrayLength(&data)-16u;let chosen=data[probeBase+11u]>.5 && (data[probeBase+1u]<0. || all(vec2u(v.pos.xy)==vec2u(vec2f(data[probeBase+1u],data[probeBase+2u]))));let which=u32(data[probeBase+3u]);let debug=u32(data[probeBase+4u]);
  if(chosen && (which==1u||which==2u)){m_uv.x=data[probeBase+6u];}
  if(chosen && (which==1u||which==3u)){m_uv.y=data[probeBase+7u];}`:"";
  const afterWarp=probeClick?`if(chosen && debug!=0u){
   let pair=select(select(m_uv,qsample,debug==3u||debug==4u),vec2f(m_crisp.r,m_ret.r),debug==5u||debug==6u);
   let val=select(pair.y,pair.x,(debug%2u)==1u);let bits=bitcast<u32>(val);
   return vec4f(vec4u(bits&255u,(bits>>8u)&255u,(bits>>16u)&255u,bits>>24u))/255.;}`:"";
'''
frame_controls = r'''
      const probe = globalThis as typeof globalThis & {
        fragmentProbe?: number[];
        warpOracle?: Record<number, [number, number | null, number | null][]>;
      };
      const parameters = probe.fragmentProbe;
      if (parameters?.length && (parameters[0] === 0 || tick + 1 === parameters[0])) {
        out.set(parameters, out.length - 16);
      } else {
        out.fill(0, out.length - 16);
      }
      for (const [index, x, y] of probe.warpOracle?.[tick + 1] ?? []) {
        if (x !== null) out[33 + index * 2] = x;
        if (y !== null) out[34 + index * 2] = y;
      }
'''

if '"target:warp"' in shader:
    # Rows in the live warp attachment are inverted. Inputs and stage readbacks use logical top-down coordinates.
    fragment_helpers = fragment_helpers.replace("vec2u(v.pos.xy)", "vec2u(vec2f(v.pos.x, params.y-v.pos.y))")
shader = insert(shader, "  const polar = /", fragment_helpers + "  const polar = /")
shader = insert(shader, ";let m_uv_orig=v.orig;", ";${beforeWarp}let m_uv_orig=v.orig;")
shader = insert(shader, " return vec4f(m_ret,1.);}", " ${afterWarp}return vec4f(m_ret,1.);}")
source = insert(source, "storageFloats: frameFloats + (hueOffset === undefined ? 0 : 12),", "storageFloats: frameFloats + (hueOffset === undefined ? 0 : 12) + 16,")
draw = "      for (const draw of geometry.draws) draw(f, signal, w, h, out);"
source = insert(source, draw, frame_controls + draw)
renderer.write_text(shader)
runtime.write_text(source)
