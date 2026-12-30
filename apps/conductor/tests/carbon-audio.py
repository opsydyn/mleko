"""Render the two project recordings through real Chromium audio nodes in memory.
Known gain and delay envelopes isolate transport timing from score evaluation.
No rendered audio is saved. The browser is offline and its output is muted.
"""
import base64
import json
from pathlib import Path
import re
import shutil
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
# The engine imports closed factories from sibling modules. Load exactly
# those factories in dependency order so no local server is required.
sources = {}
def include(path):
    path = path.resolve()
    if path in sources:
        return
    assert path.is_relative_to(root/'src')
    code = path.read_text()
    imports = re.compile(r"^import .* from '([.][^']+)';$",re.MULTILINE)
    for name in imports.findall(code):
        include(path.parent / name)
    sources[path] = re.sub('^export ', '', imports.sub('',code), flags=re.MULTILINE)

include(root / 'src/engine.mjs')
include(root / 'src/carbon-transport.mjs')
factory = '\n'.join(sources.values())
wasm = base64.b64encode((root/'dist/mleko.wasm').read_bytes()).decode()
score = (root/'Carbon.mleko').read_text()
metadata = json.loads((root/'assets/track.json').read_text())
recordings = [base64.b64encode((root/'assets'/name).read_bytes()).decode()
              for name in ('loop.mp3', 'last-ride.mp3')]
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    p = browser.new_page(offline=True)
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('request', lambda r: errors.append(r.url[:80]))
    p.set_content('<button id="start">Play</button>')
    p.add_script_tag(content=factory)
    report = p.evaluate("""async ([recordings,wasm,score,metadata])=>{
      const sr=48000, frames=sr*1.4;
      const bytes=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0)).buffer;
      const decoder=new OfflineAudioContext(2,1,sr);
      const [a,b]=await Promise.all(recordings.map(str=>decoder.decodeAudioData(bytes(str))));
      const grid=(tempo,offset=0)=>({
        beatAt:t=>(t-offset)*tempo/60, secondsAt:x=>offset+x*60/tempo, tempoAt:()=>tempo,
      });
      const gridA=grid(120),gridB=grid(100,0.12);
      function setup(context,compute){
        const t=createCarbonTransport(context,(x,y,liveA,liveB,ar,br)=>({
          gainA:0,gainB:0,wetA:0,wetB:0,delayA:0.25,delayB:0.5,bpmA:120*ar,bpmB:100*br,
          ...compute(x,y,liveA,liveB),
        }));
        t.load(0,a,gridA);t.load(1,b,gridB);t.seek(0,5);t.seek(1,9);
        return t;
      }
      async function render(compute,event) {
        const ctx=new OfflineAudioContext(2,frames,sr);
        // Start the scheduler before rendering. Offline contexts advance
        // much faster than wall time, so refill the horizon at each pause.
        const clock={
          get currentTime(){return ctx.currentTime;},state:'running', destination:ctx.destination,
        };
        for (const method of ['createBufferSource','createDelay','createGain','createWaveShaper',
                              'createDynamicsCompressor']) clock[method]=ctx[method].bind(ctx);
        const t=setup(clock,compute);
        await t.play();
        const steps=Array.from({length:10},(_,i)=>ctx.suspend((i+1)*0.125));
        const result=ctx.startRendering();
        for (let i=0;i<steps.length;i++) {
          await steps[i];
          if(event)event(t,i+1);
          t.refresh();
          await ctx.resume();
        }
        const out=await result;
        t.pause();
        return [out.getChannelData(0),out.getChannelData(1)];
      }
      const soloA=await render(()=>({gainA:0.3}));
      const soloB=await render(()=>({gainB:0.25}));
      const pair=await render(()=>({gainA:0.3,gainB:0.25}));
      const switched=await render((x)=>x<5.5?{gainA:0.3}:{gainB:0.25});
      const ducked=await render((x)=>({gainA:x<5.5?0.3:0.15}));
      const echo=await render(()=>({gainA:0.3,wetA:0.15}));
      const stopped=await render(()=>({gainA:0.3,wetA:0.15}),(t,k)=>{if(k===4)t.pause(0)});
      const hot=await render(()=>({gainA:2,gainB:2,wetA:2,wetB:2}));
      // Complete native path: decode -> scan both streams -> compile the
      // actual score -> render with and without each family of cross routes.
      const engine=await makeEngine(bytes(wasm),metadata);
      const decks=await Promise.all([engine.scanDeck(0,a),engine.scanDeck(1,b)]);
      const plan=engine.compile(score);
      if(!plan.ok)throw Error(plan.message);
      const timelines=decks.map((d,i)=>d.gridFor(plan.decks[i]));
      const noDucks=engine.carbon.check(score.split('\\n').filter(line=>!line.trim().startsWith('duck(')).join('\\n'));
      const noEcho=engine.carbon.check(score.split('\\n').filter(line=>!line.trim().startsWith('echo(')).join('\\n'));
      const native=program=>render((x,y,liveA,liveB)=>{
        const a=decks[0].signals(timelines[0],x,liveA);
        const b=decks[1].signals(timelines[1],y,liveB);
        return {...engine.carbon.frame({a,b},program),bpmA:a.bpm,bpmB:b.bpm};
      });
      const scored=await native(plan);
      const unducked=await native(noDucks);
      const dry=await native(noEcho);
      const channels=[0,1].map(channel=>{
        function rms(fn,start=0.1,end=1.3){
          const first=Math.round(sr*start),last=Math.round(sr*end);
          let s=0;
          for(let i=first;i<last;i++){const x=fn(i);s+=x*x;}
          return Math.sqrt(s/(last-first));
        }
        const A=soloA[channel], B=soloB[channel];
        const total=rms(i=>pair[channel][i]);
        return {
          scoreRms:rms(i=>scored[channel][i]),
          duckChangeRms:rms(i=>scored[channel][i]-unducked[channel][i]),
          echoChangeRms:rms(i=>scored[channel][i]-dry[channel][i]),
          rmsA:rms(i=>A[i]),rmsB:rms(i=>B[i]),rmsBoth:total,
          pairResidual:rms(i=>pair[channel][i]-A[i]-B[i])/total,
          earlyResidual:rms(i=>switched[channel][i]-A[i],0.1,0.46),
          lateResidual:rms(i=>switched[channel][i]-B[i],0.58),
          duckRatio:rms(i=>ducked[channel][i],0.63)/rms(i=>A[i],0.63),
          echoResidual:rms(i=>echo[channel][i]-A[i]-0.5*A[i-6000],0.25)/total,
          echoDelta:rms(i=>echo[channel][i]-A[i],0.25),
          stoppedRms:rms(i=>stopped[channel][i],0.57),
          hotPeak:hot[channel].reduce((v,x)=>Math.max(v,Math.abs(x)),0),
        };
      });
      const ctx=new AudioContext({sampleRate:sr});
      await ctx.suspend();
      let controls=0;
      const t=setup(ctx,()=>{controls++;return {gainA:0.32,gainB:0.32,wetB:0.13}});
      const logs=[];
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(when,offset){
        logs.push({when,offset,rate:this.playbackRate.value});
        return start.call(this,when,offset);
      };
      startButton();
      function startButton(){
        document.getElementById('start').onclick=()=>t.play();
        window.test={t,ctx,gridA,gridB,logs,get controls(){return controls}};
      }
      return {channels,scoreTempos:timelines.map((g,i)=>g.tempoAt(i?9:5)),sampleRate:sr,delaySeconds:0.125,seconds:frames/sr};
    }""", [recordings,wasm,score,metadata])
    p.click('#start')
    p.wait_for_function('()=>test.t.state(0).time>5.19',timeout=8000)
    live = p.evaluate("""async()=>{
      const {ctx,t,logs,gridA,gridB}=test;
      const synchronized=t.sync(1);
      await new Promise(r=>setTimeout(r,210));
      const a=t.state(0),b=t.state(1);
      const diff=gridA.beatAt(a.time)-gridB.beatAt(b.time);
      t.pause(1);
      await new Promise(r=>setTimeout(r,125));
      const moved=t.state(0).time-a.time,held=t.state(1).time-b.time;
      t.pause();
      await ctx.close();
      return {synchronized,logs,moved,held,phaseError:Math.abs(diff-Math.round(diff)),
              matchedRate:b.rate,controls:test.controls};
    }""")
    result = dict(browser=browser.version,muted=True,offline=True,errors=errors,live=live,**report)
    print(json.dumps(result,indent=2))
    assert not errors, errors
    for ch in report['channels']:
        assert min(ch['scoreRms'],ch['duckChangeRms'],ch['echoChangeRms'])>1e-5, ch
        assert min(ch['rmsA'],ch['rmsB'],ch['rmsBoth'],ch['echoDelta']) > 0.001, ch
        assert ch['pairResidual']<0.001 and ch['echoResidual']<0.001, ch
        assert max(ch['earlyResidual'],ch['lateResidual'],ch['stoppedRms'])<1e-6, ch
        assert abs(ch['duckRatio']-0.5)<0.001 and 0.5<ch['hotPeak']<1, ch
    assert len(live['logs'])==3 and live['logs'][0]['when']==live['logs'][1]['when']
    assert live['synchronized'] and live['controls']>60 and abs(live['matchedRate']-1.2)<1e-6
    assert abs(live['held'])<0.02 and live['moved']>0.06 and live['phaseError']<0.02, live
