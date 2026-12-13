"""Compare full-size half-float history buffers in separate, untimed runs."""
import json, subprocess, sys
from pathlib import Path
from probes import before, after

here = Path(__file__).resolve().parent
out, pack = map(Path,sys.argv[1:])
capture = """
      const hashes = [];
      let display;

      const buffer = dev.createBuffer({
        size: w*h*8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST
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
          let sum = 0, peak = 0, saturated = 0;
          for (let i=0;i<data.length;i+=4) {
            sum += data[i]+data[i+1]+data[i+2];
            const high = Math.max(data[i],data[i+1],data[i+2]);
            peak = Math.max(peak, high);
            if (high === 255) saturated++;
          }
          display = {frame:n, mean:sum/(w*h*3), peak, saturated};
          buffer.unmap();
        }
        if (![1,30,120,240,480].includes(n)) continue;
        const pair = [];
        for (const {texture} of window.feedbackPair) {
          if (texture.format !== 'rgba16float' || texture.width !== w || texture.height !== h)
            throw Error('unexpected feedback format or size');
          const enc = dev.createCommandEncoder();
          enc.copyTextureToBuffer({texture}, {buffer,bytesPerRow:w*8}, [w,h]);
          dev.queue.submit([enc.finish()]);
          await buffer.mapAsync(GPUMapMode.READ);
          const digest = await crypto.subtle.digest('SHA-256',buffer.getMappedRange());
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
    extra = [
        [assignment, "window.feedbackPair="+assignment],
        ["size:[t,r],format:i,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT}),o=a.createView(),s=e=>n.createBindGroup",
         "size:[t,r],format:i,usage:GPUTextureUsage.COPY_SRC|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT}),o=a.createView(),s=e=>n.createBindGroup"],
    ]
    anchor = "for (const [from, to] of ["
    assert src.count(anchor)==1
    return src.replace(anchor,anchor+json.dumps(extra)[1:-1]+",")
baseline = json.loads((here.parent/"mleko-blur/measurements.json").read_text())["rows"]
rows = []
for index in (1,2):
    for width in (1920,3840):
        # Use the brightest sampled frame from the retained baseline.
        levels = next(r['web']['levels'] for r in baseline if r['index']==index and r['width']==width)
        peak = levels.index(max(levels))*4+1
        row = dict(index=index,width=width)
        for key,src,binding in [('before',before,'pe=[Ee(),Ee()]'),('after',after,'me=[Oe(),Oe()]')]:
            run = subprocess.run(['node','--input-type=module','-',out,pack,str(index),str(width),'480'],
                                 input=probe(src,binding).replace("n === FRAME",f"n === {peak}"),cwd=here,text=True,capture_output=True)
            if run.returncode:
                raise RuntimeError(run.stderr)
            row[key]=json.loads(run.stderr)
        hashes=row['before']['hashes']
        assert len(hashes)==5 and all(len(h['pair'])==2 for h in hashes)
        assert len(set(h['pair'][1] for h in hashes))>1
        row['match']=hashes==row['after']['hashes']
        print(index+1,width,row['match'],flush=True)
        rows.append(row)
with (out/'history.json').open('x') as f:
    json.dump(rows,f,indent=2)
    f.write('\n')
assert all(r['match'] for r in rows)
