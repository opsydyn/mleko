"""Compare the retained 4K texture for fine and balanced feedback in separate, untimed runs."""
import json, subprocess, sys
from pathlib import Path
from probes_balanced import after

here = Path(__file__).resolve().parent
out, pack = map(Path,sys.argv[1:])
capture = """
      const hashes = [];


      const buffer = dev.createBuffer({
        size: Math.max(1920*1080*8,w*h*8), usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
      });
      for (let n = 1; n <= count; n++) {
        graph.step();
        if (![1,30,120,240,480].includes(n)) continue;
        const pair = [];
        for (const {texture} of [window.surfaces.get("target:fine")]) {
          const {width:sw,height:sh}=texture;
          if (texture.format !== 'rgba16float' || sw !== 3840 || sh !== 3840*9/16)
            throw Error('unexpected feedback format or size');
          const enc = dev.createCommandEncoder();
          enc.copyTextureToBuffer({texture}, {buffer,bytesPerRow:sw*8}, [sw,sh]);
          dev.queue.submit([enc.finish()]);
          await buffer.mapAsync(GPUMapMode.READ);
          const digest = await crypto.subtle.digest('SHA-256',buffer.getMappedRange(0,sw*sh*8));
          buffer.unmap();
          pair.push(new Uint8Array(digest).toHex());
        }
        hashes.push({frame:n,pair});
      }
      buffer.destroy();
      return {times:[],hashes,blocks:window.blocks,...graph.stats(),...window.mlekoProbe.stats};
"""
def probe(src, assignment):
    src = src[:src.index("      const times = [];")] + capture + src[src.index("    },\n    { w, h, count },"):]
    target = "size:[e,t],format:r,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT}),a=i.createView(),o=e=>n.createBindGroup"
    extra = [[assignment, "(window.surfaces=ke,"+assignment+")"],
             [target,target.replace("usage:","usage:GPUTextureUsage.COPY_SRC|")]]
    anchor = "for (const [from, to] of ["
    assert src.count(anchor)==1
    return src.replace(anchor,anchor+json.dumps(extra)[1:-1]+",")
rows=[]
for index in (1,2,8,10):
    row=dict(index=index)
    for mode in ('fine','balanced'):
        script=probe(after.replace('feedback=balanced','feedback='+mode),'ye=[Ne(k,M),Ne(k,M)]')
        run=subprocess.run(['node','--input-type=module','-',out,pack,str(index),'3840','480'],
                           input=script.encode(),cwd=here,capture_output=True)
        if run.returncode: raise RuntimeError(run.stderr)
        row[mode]=json.loads(run.stderr)
    hashes=row['fine']['hashes']
    assert len(hashes)==5 and len(set(h['pair'][0] for h in hashes))>1
    row['match']=hashes==row['balanced']['hashes']
    print(index+1,row['match'],flush=True)
    rows.append(row)
with (out/'retained.json').open('x') as f:
    json.dump(rows,f,indent=2)
    f.write('\n')
assert all(r['match'] for r in rows)
