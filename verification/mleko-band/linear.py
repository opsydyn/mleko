"""Diagnostic shader substitutions only. Run flower.py with the bilinear base."""
from probes_band import before, after, here
from pathlib import Path
import sys,json,subprocess
out,pack=map(Path,sys.argv[1:])
rows={}
def adjusted(gain):
    anchor='for (const [from, to] of ['
    assert after.count(anchor)==1
    return after.replace(anchor,anchor+json.dumps(["let base=textureLoad(mainImage,block,0);","let base=textureSampleLevel(mainImage,linearSampler,v.uv,0.);"])+","+json.dumps(["(value-mean)*gain",f"(value-mean)*gain*{gain}"])+",")
for label,src in [('fine',adjusted(1.0)),('half',adjusted(0.5)),('quarter',adjusted(0.25)),('zero',adjusted(0.0))]:
    src=src[:src.index('          let j = 0;')]+"""
          const means=new Float64Array(6);
          for(let y=0;y<h;y++){
            let even=0,odd=0;
            for(let x=y*w*4;x<(y+1)*w*4;x+=8){
              for(let i=x;i<x+8;i+=4){
                if(i>y*w*4) for(let c=0;c<3;c++)means[4]+=Math.abs(px[i+c]-px[i+c-4]);
                if(Math.max(px[i],px[i+1],px[i+2])===255) means[5]++;
              }
              even+=px[x]+px[x+1]+px[x+2];
              odd+=px[x+4]+px[x+5]+px[x+6];
            }
            means[(y%2)*2]+=even;
            means[(y%2)*2+1]+=odd;
          }
          buf.unmap();
          await window.save(new Uint8Array(means.buffer).toBase64());
"""+src[src.index('        }\n      }\n      await dev.queue.onSubmittedWorkDone();'):]
    run=subprocess.run(['node','--input-type=module','-',out,pack,'8','3840','480'],input=src.encode(),cwd=here,capture_output=True)
    if run.returncode: raise RuntimeError(run.stderr)
    import struct
    frames=[[*[v/(1920*1080*3) for v in sums[:4]],sums[4]/(3839*2160*3),sums[5]] for sums in struct.iter_unpack('<6d',run.stdout)]
    assert len(frames)==120
    avg=[sum(col)/120 for col in zip(*frames)]
    rows[label]=dict(mean=sum(avg[:4])/4,phases=avg[:4],contrast=avg[4],saturated=avg[5],frames=frames,gpu=json.loads(run.stderr))
    print(label,sum(avg[:4])/4,avg,flush=True)
with (out/'linear.json').open('x') as f:
    json.dump(rows,f,indent=2)
    f.write('\n')
