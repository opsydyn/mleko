"""Apply in the disposable checkout after the early-frame browser patch."""
from pathlib import Path
p = Path("packages/mleko/src/legacy.ts")
s = p.read_text()
marker = 'storageFloats: randomOffset'
assert s.count(marker)==1
s=s.replace(marker,'storageFloats: 993 + randomOffset')
marker = '      for (const draw of geometry.draws)'
s=s.replace(marker,'''      const probe = window as unknown as {peak?: number; waveMode?: number; vertices?: Float32Array};
      const start = out.length - 993;
      out[start] = probe.peak === tick+1 ? probe.waveMode ?? 0 : 0;
      if (out[start] === 2) out.set(probe.vertices!, start+1);
'''+marker)
p.write_text(s)
p = Path("packages/mleko/src/legacy-geometry.ts")
s = p.read_text()
marker='code: stages[last]!.code + "\\n// trace-custom"'
assert s.count(marker)==1
s=s.replace(marker,'''code: stages[last]!.code.replace(
      "@vertex fn vertex(@builtin(vertex_index) id:u32,@builtin(instance_index) copy:u32)->Point",
      "fn waveVertex(id:u32,copy:u32)->Point"
    ).replace("return p;}", `
      let base=arrayLength(&data)-993u;
      if(data[base]==1. && copy>=2u){p.pos.y+=1./params.y-1./params.x;}
      if(data[base]==2.){
        let k=base+1u+(copy*31u+id)*8u;
        p.pos=vec4f(data[k],data[k+1u],data[k+2u],data[k+3u]);
        p.color=vec4f(data[k+4u],data[k+5u],data[k+6u],data[k+7u]);}
      return p;}
      @vertex fn vertex(@builtin(vertex_index) id:u32,@builtin(instance_index) copy:u32)->Point{return waveVertex(id,copy);}`) + "\\n// trace-custom"''')
p.write_text(s)
p=Path("packages/webgpu/src/graph-session.ts")
s=p.read_text().replace('if (texture.format !== "rgba8unorm")','if (texture.format !== "rgba8unorm" && texture.format !== "rgba32float")').replace('const row = texture.width * 4,','const row = texture.width * (texture.format === "rgba32float" ? 16 : 4),')
marker='          const pass = encoder.beginRenderPass'
assert s.count(marker)==1
p.write_text(s.replace(marker,'''          if (tracing && stage.code.endsWith("// trace-custom")) {
            if(stage.vertices!==31 || stage.instances!==4) throw Error("Unexpected wave dimensions");
            const module=device.createShaderModule({code:stage.code+`
              @vertex fn inspect(@builtin(vertex_index) id:u32,@builtin(instance_index) copy:u32)->Point {
                let point=waveVertex(id/2u,copy);
                let xy=vec2f((f32(id)+0.5)/64.*2.-1.,1.-(f32(copy)+0.5)/4.*2.);
                return Point(vec4f(xy,0,1),select(point.pos,point.color,id%2u==1u));
              }
              @fragment fn values(p:Point)->@location(0) vec4f{return p.color;}`});
            const pipe=device.createRenderPipeline({layout:localLayouts.standard, vertex:{module,entryPoint:"inspect"},
              fragment:{module,entryPoint:"values",targets:[{format:"rgba32float"}]}, primitive:{topology:"point-list"}});
            const values=device.createTexture({size:[64,4],format:"rgba32float",usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
            const trace=encoder.beginRenderPass({colorAttachments:[{view:values.createView(),loadOp:"clear",storeOp:"store",clearValue:[0,0,0,0]}]});
            trace.setPipeline(pipe);trace.setBindGroup(0,localGroup);trace.draw(62,4);trace.end();
            capture("vertices",values);
          }
'''+marker))
