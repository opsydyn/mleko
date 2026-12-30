"""Measure the rendered Carbon lock in Chromium, offline and muted.

The left/right channels carry separate decks. Scan isolated decaying clicks,
then feed pure calibration tones through exactly the same measured beat grids.
No media files, speakers or network requests are used.
"""
import base64
import json
from pathlib import Path
import re
import shutil

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
sources = {}
imports = re.compile(r"^import .* from '([.][^']+)';$", re.MULTILINE)


def include(path):
    path = path.resolve()
    if path in sources:
        return
    assert path.is_relative_to(root / 'src')
    code = path.read_text()
    for name in imports.findall(code):
        include(path.parent / name)
    sources[path] = re.sub('^export ', '', imports.sub('', code), flags=re.MULTILINE)


include(root / 'src/engine.mjs')
include(root / 'src/carbon-locked.mjs')
binary = base64.b64encode((root / 'dist/mleko.wasm').read_bytes()).decode()
# Preserve the real score, including lock, automatic grids and tempo keys.
score = (root / 'Lock.mleko').read_text()
score = re.sub(r'^\s*(?:echo|duck)\(.*\)$', '', score, flags=re.MULTILINE)
score = re.sub(r'mix: [\d.]+', 'mix: 0.5', score)
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    page.add_script_tag(content='\n'.join(sources.values()))
    report = page.evaluate("""async ([binary,score])=>{
      const engine=await makeEngine(Uint8Array.from(atob(binary),c=>c.charCodeAt(0)),{events:[],kicks:[]});
      const plan=engine.compile(score);
      if(!plan.ok || !plan.lock?.enabled || !plan.pace.length || plan.routes.length)
        throw Error(plan.message||'Expected a dry locked score with pace keys');
      const sr=48000, count=97, frequencies=[440,997], windowSeconds=.4;
      const bpm=(d,i)=>d?145-.43*i:100+.45*i;
      const source=[.2,.27].map((t,d)=>{
        const a=[t];
        for(let i=1;i<count;i++)a.push(a.at(-1)+60/bpm(d,i-1));
        return a;
      });
      function buffer(d,tones){
        const length=Math.ceil((source[d].at(-1)+.65)*sr);
        const b=new AudioBuffer({length,sampleRate:sr,numberOfChannels:2});
        const channel=b.getChannelData(d);
        if(tones){
          for(let j=0;j<length;j++)channel[j]=.45*Math.sin(2*Math.PI*frequencies[d]*j/sr);
        }else{
          for(const time of source[d]){
            const start=Math.round(sr*time);
            for(let j=0;j<300;j++)channel[start+j]=.85*Math.exp(-j/32);
          }
        }
        return b;
      }
      const clicks=[buffer(0,false),buffer(1,false)];
      const scans=await Promise.all(clicks.map((b,d)=>engine.scanDeck(d,b)));
      const grids=scans.map((s,d)=>s.gridFor(plan.decks[d]));
      if(!grids.every(g=>g.reliable&&g.adaptive))
        throw Error('Scan failed to recover both changing grids: '+JSON.stringify(grids));
      function evaluate(ta,tb,pa,pb,ra,rb){
        const a=scans[0].signals(grids[0],ta,pa,ra),b=scans[1].signals(grids[1],tb,pb,rb);
        const frame=engine.carbon.frame({a,b,mix:-1},plan);
        return {...frame,bpmA:a.bpm,bpmB:b.bpm};
      }
      // Bound the render using a reference integration of the score pace
      // over the known source beats, independent of the transport clock.
      let seconds=.2;
      for(let i=0;i<count-1;i++)
        for(let k=0;k<100;k++)seconds+=.6/bpm(0,i)/engine.carbon.pace(i+(k+.5)/100,plan);
      const frames=Math.ceil(sr*(seconds+.25));
      const stats=[];
      async function render(buffers){
        const ctx=new OfflineAudioContext(2,frames,sr);
        const clock={state:'running',destination:ctx.destination,get currentTime(){return ctx.currentTime;}};
        for(const k of ['createBufferSource','createBuffer','createDelay','createGain',
                        'createWaveShaper','createDynamicsCompressor'])clock[k]=ctx[k].bind(ctx);
        const transport=createLockedTransport(clock,evaluate,()=>{},engine);
        buffers.forEach((b,i)=>transport.load(i,b,grids[i]));
        await transport.play();
        // Offline time advances faster than setInterval. Explicitly replenish
        // the production scheduler at 250 ms checkpoints inside its horizon.
        const pauses=[];
        for(let i=.25;i<(frames-256)/sr;i+=.25)pauses.push(ctx.suspend(i));
        const rendered=ctx.startRendering();
        for(const step of pauses){
          await step;
          transport.pump();
          const row=transport.rowAt();
          if(row.reason!=='locked')throw Error('Unexpected transport state '+row.reason);
          await ctx.resume();
        }
        const out=await rendered;
        stats.push(transport.stats);
        transport.pause();
        return [out.getChannelData(0),out.getChannelData(1)];
      }
      // Detect each actual attack from the rendered samples, without access
      // to the clock or predicted beat locations. Split after 2 ms of quiet.
      function peaks(channel){
        let last=-1000;
        const indices=[];
        for(let i=0;i<channel.length;i++){
          if(!Number.isFinite(channel[i]))throw Error('Invalid click sample');
          if(Math.abs(channel[i])<.01)continue;
          if(i-last>.002*sr)indices.push(i);
          else if(Math.abs(channel[i])>Math.abs(channel[indices.at(-1)]))indices[indices.length-1]=i;
          last=i;
        }
        if(indices.length!==count)throw Error('Expected '+count+' peaks, got '+indices.length+': '+indices);
        return indices.map(i=>i/sr);
      }
      const [left,right]=(await render(clicks)).map(peaks);
      const beats=left.map((outputA,i)=>({
        beat:i,sourceA:source[0][i],sourceB:source[1][i],bpmA:bpm(0,i),bpmB:bpm(1,i),
        gridA:grids[0].secondsAt(i),gridB:grids[1].secondsAt(i),
        outputA,outputB:right[i],deltaMs:1000*(right[i]-outputA)
      }));
      // Interpolated positive zero crossings, measured on the output bus.
      function pitch(x,start,size){
        let first,last,cycles=0;
        for(let j=start;j<start+size;j++){
          if(!Number.isFinite(x[j]))throw Error('Invalid tone sample');
          if(x[j]<=0&&x[j+1]>0){
            const sample=j-x[j]/(x[j+1]-x[j]);
            first??=sample;
            last=sample;
            cycles++;
          }
        }
        if(cycles<10)throw Error('Missing tone in window starting '+start/sr);
        return (cycles-1)*sr/(last-first);
      }
      const [a,b]=await render([buffer(0,true),buffer(1,true)]);
      const windows=[],size=windowSeconds*sr;
      for(let i=.1*sr;i+size<frames;i+=size){
        const hzA=pitch(a,i,size),hzB=pitch(b,i,size);
        windows.push({time:(i+size/2)/sr,hzA,hzB,
          centsA:1200*Math.log2(hzA/frequencies[0]),centsB:1200*Math.log2(hzB/frequencies[1])});
      }
      const errors=beats.map(r=>Math.abs(r.deltaMs)).sort((a,b)=>a-b);
      const summary={beatCount:beats.length,windowCount:windows.length,
        meanAbsMs:errors.reduce((a,b)=>a+b,0)/errors.length,
        p95AbsMs:errors[Math.ceil(errors.length*.95)-1],maxAbsMs:errors.at(-1),
        maxAbsCentsA:Math.max(...windows.map(r=>Math.abs(r.centsA))),
        maxAbsCentsB:Math.max(...windows.map(r=>Math.abs(r.centsB)))};
      // A separate scan and render with variable-level ringing attacks,
      // a broadband noise floor and an eight-beat hole in both pulse trains.
      const rough=[0,1].map(d=>{
        let seed=134+d;
        const b=buffer(d,false),channel=b.getChannelData(d);
        for(let j=0;j<channel.length;j++){
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          channel[j]=.024*(seed/2**31-1);
        }
        for(const [i,time] of source[d].entries()){
          if(i>=45 && i<53)continue;
          const start=Math.round(time*sr),level=.66+.18*Math.cos(1.7*i+2*d);
          for(let j=0;j<2000;j++)
            channel[start+j]+=level*Math.sin(.014*j)*Math.exp(-j/420);
        }
        return b;
      });
      for(let d=0;d<2;d++){
        scans[d]=await engine.scanDeck(d,rough[d]);
        grids[d]=scans[d].gridFor(plan.decks[d]);
        if(!grids[d].reliable || !grids[d].adaptive)throw Error('Noisy grid lost');
      }
      function attacks(x){
        const indices=[];
        let prior=-sr;
        for(let j=0;j<x.length;j++){
          if(!Number.isFinite(x[j]))throw Error('Bad sample');
          if(Math.abs(x[j])<.041)continue;
          if(j-prior>sr*.075)indices.push(j);
          prior=j;
        }
        if(indices.length!==count-8)throw Error('Noisy attack count '+indices.length);
        return indices.map(j=>j/sr);
      }
      const [ra,rb]=(await render(rough)).map(attacks);
      const noisy=ra.map((outputA,i)=>({beat:i<45?i:i+8,outputA,outputB:rb[i],deltaMs:1000*(rb[i]-outputA)}));
      const gaps=noisy.map(p=>Math.abs(p.deltaMs)).sort((a,b)=>a-b);
      summary.noisyCount=noisy.length;
      summary.noisyMaxMs=gaps.at(-1);
      summary.noisyP95Ms=gaps[Math.ceil(gaps.length*.95)-1];
      return {noisy,sampleRate:sr,duration:frames/sr,frequencies,windowSeconds,pace:plan.pace,
        description:'Offline Chromium, dry 0.5 mix, A left, B right. Timing is B minus A. Times in seconds.',
        stats,summary,beats,windows};
    }""", [binary, score])
    report['chromium'] = browser.version

assert not errors, errors
s = report['summary']
print(json.dumps(s, indent=2))
assert all(r['misses'] == 0 for r in report['stats'])
assert s['maxAbsMs'] < .5
assert s['noisyMaxMs'] < 2
assert s['maxAbsCentsA'] < 3 and s['maxAbsCentsB'] < 3
(root / 'evidence/lock-audio.json').write_text(json.dumps(report, indent=2) + '\n')
