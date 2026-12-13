"""Compare full-size half-float history buffers in separate, untimed runs."""
import json, subprocess, sys
from pathlib import Path
from probes_balanced import before,after

here = Path(__file__).resolve().parent
out, pack = map(Path,sys.argv[1:])
capture = """
      const hashes = [];
      let display;

      const buffer = dev.createBuffer({
        size: Math.max(1920*1080*8,w*h*8), usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
      });
      for (let n = 1; n <= count; n++) {
        graph.step();
        if (n === FRAME) {
          const tex = window.surface;
          const copy = dev.createCommandEncoder();
          copy.copyTextureToBuffer({texture:tex},{buffer,bytesPerRow:w*4},[w,h]);
          dev.queue.submit([copy.finish()]);
          await buffer.mapAsync(GPUMapMode.READ);
          const data = new Uint8Array(buffer.getMappedRange(),0,w*h*4);
          const phases=[0,0,0,0], horizontal=[0,0], vertical=[0,0];
          let detail=0, sum = 0, peak = 0, saturated = 0;
          for (let i=0;i<data.length;i+=4) {
            if(i%(4*w)) for(let c=0;c<3;c++) detail+=Math.abs(data[i+c]-data[i+c-4]);
            const x=(i/4)%w,y=Math.floor(i/(4*w));
            for(let c=0;c<3;c++){
              phases[(y%2)*2+x%2]+=data[i+c];
              if(x) horizontal[x%2]+=Math.abs(data[i+c]-data[i+c-4]);
              if(y) vertical[y%2]+=Math.abs(data[i+c]-data[i+c-4*w]);
            }
            sum += data[i]+data[i+1]+data[i+2];
            const high = Math.max(data[i],data[i+1],data[i+2]);
            peak = Math.max(peak, high);
            if (high === 255) saturated++;
          }
          display = {frame:n,phases:phases.map(v=>4*v/(3*w*h)),
            horizontal:horizontal.map((v,i)=>v/(3*h*(w/2-1+i))),
            vertical:vertical.map((v,i)=>v/(3*w*(h/2-1+i))), contrast:detail/(h*(w-1)*3), mean:sum/(w*h*3), peak, saturated};
          if (w===3840) {
            const crop = new Uint8Array(512*288*3);
            let j=0;
            for(let y=h/2-144;y<h/2+144;y++) for(let x=w/2-256;x<w/2+256;x++) {
              const k=(w*y+x)*4;
              crop[j++]=data[k+(tex.format==="bgra8unorm"?2:0)];
              crop[j++]=data[k+1];
              crop[j++]=data[k+(tex.format==="bgra8unorm"?0:2)];
            }
            await window.save(crop.toBase64());
          }
          buffer.unmap();
        }
        if (![1,30,120,240,480].includes(n)) continue;
        const pair = [];
        for (const {texture} of window.feedbackPair) {
          const {width:sw,height:sh}=texture;
          if (texture.format !== 'rgba16float' || sw !== EXPECT || sh !== EXPECT*9/16)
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
      return {times:[],display,hashes,blocks:window.blocks,...graph.stats(),...window.mlekoProbe.stats};
"""
def probe(src, assignment):
    src = src[:src.index("      const times = [];")] + capture + src[src.index("    },\n    { w, h, count },"):]
    target = "size:[e,t],format:r,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT}),a=i.createView(),o=e=>n.createBindGroup"
    extra = [[assignment, "window.feedbackPair="+assignment],
             [target,target.replace("usage:","usage:GPUTextureUsage.COPY_SRC|")]]
    anchor = "for (const [from, to] of ["
    assert src.count(anchor)==1
    return src.replace(anchor,anchor+json.dumps(extra)[1:-1]+",")
baseline = json.loads((here.parent/"mleko-blur/measurements.json").read_text())["rows"]
rows=[]
for index in (1,2,8):
    levels=next(r['web']['levels'] for r in baseline if r['index']==index and r['width']==1920)
    peak=levels.index(max(levels))*4+1
    for width in (3840,):
        row=dict(index=index,width=width)
        for key,src,binding in [('before',before,'me=[Oe(C,T),Oe(C,T)]'),('after',after,'ye=[Ne(k,M),Ne(k,M)]')]:
            script=probe(src,binding).replace("n === FRAME",f"n === {peak}").replace('EXPECT',str(1920))
            run=subprocess.run(['node','--input-type=module','-',out,pack,str(index),str(width),'480'],
                               input=script.encode(),cwd=here,capture_output=True)
            if run.returncode: raise RuntimeError(run.stderr)
            row[key]=json.loads(run.stderr)
            if width==3840:
                assert len(run.stdout)==512*288*3
                (out/f'{index}-{key}.rgb').write_bytes(run.stdout)
        if width==3840:
            hashes=row['before']['hashes']
            assert len(hashes)==5 and all(len(h['pair'])==2 for h in hashes)
            assert len(set(h['pair'][1] for h in hashes))>1
        original=json.loads((here.parent/'mleko-scale/history.json').read_text())
        assert hashes==next(r['after']['hashes'] for r in original if r['index']==index and r['width']==width)
        row['match']=hashes==row['after']['hashes']
        print(index+1,width,row['match'],row['before']['display'],row['after']['display'],flush=True)
        rows.append(row)
with (out/'history.json').open('x') as f:
    json.dump(rows,f,indent=2)
    f.write('\n')
assert all(r['match'] for r in rows)
