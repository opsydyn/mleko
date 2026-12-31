"""Measure beat-loop periods and continuity in the shipped player's PCM.

A single amplitude marker on one diagnostic carrier must repeat. The other
carrier slowly grows in level and must follow the uninterrupted reference
take. Distinct grid tempos make a playback-rate shortcut change its pitch.
A second take adds a burst wholly past the loop boundary. This must not
spill into the outgoing stretch grain, even at a half-grain wrap.
"""
import hashlib
import json
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
player = (root / 'dist/Carbon-Cue.html').read_bytes()
module = player.decode().split('<script type="module">', 1)[1]
end = module.index('\n', module.index('const engine=await makeEngine(binary,'))
module = module[:end] + '\nwindow.fixture={engine,createLockedTransport};'
score = '''score "Loop probe" {
  source dawn : Deck = local(ink: ice, trim: 0.85, tempo: 120bpm, origin: 0ms)
  source dusk : Deck = local(ink: peach, trim: 0.85, tempo: 128bpm, origin: 0ms)
  carbon(master: dawn, cycle: 8beat) {
    beatloop(DECK, at: 1beat, length: SIZEbeat, enabled: ACTIVE)
    lock(dusk, to: dawn, pitch: preserve, offset: 0beat, enabled: true)
    phrase(length: 8beat, search: 16beat, confidence: 0.75, enabled: true)
    at(0beat, mix: 0.5, pull: 0.5, scatter: 0.3)
  }
}'''
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    page.evaluate('window.setInterval=()=>0')
    page.add_script_tag(type='module', content=module)
    page.wait_for_function('()=>!!window.fixture')
    report = page.evaluate("""async source=>{
      const {engine,createLockedTransport}=fixture;
      const sr=48000, length=8*sr, bpm=[120,128], hz=[317,613], marker=1.24;
      const expect=(x,label,data)=>{ if(!x)throw Error(label+' '+JSON.stringify(data)); };
      async function probe(looped,beats) {
        const other=1-looped, period=beats*60/bpm[0];
        const buffers=hz.map((freq,d)=>{
          const buffer=new AudioBuffer({length,sampleRate:sr,numberOfChannels:2});
          const data=buffer.getChannelData(d);
          for(let i=0;i<length;i++){
            const phase=(i/sr*bpm[d]/60-marker)/.08;
            const pulse=Math.abs(phase)<1 ? .18*(1+Math.cos(phase*Math.PI))/2 : 0;
            data[i]=(d===looped?.09+pulse:.09+.05*i/length)*Math.sin(2*Math.PI*freq*i/sr);
          }
          return buffer;
        });
        const scans=await Promise.all(buffers.map((b,d)=>engine.scanDeck(d,b)));
        async function render(active,audio=buffers){
          const plan=engine.compile(source.replace('DECK',looped?'dusk':'dawn')
            .replace('SIZE',beats).replace('ACTIVE',active));
          if(!plan.ok)throw Error(plan.message);
          const grids=scans.map((s,d)=>s.gridFor(plan.decks[d],plan));
          function evaluate(ta,tb,pa,pb,ra,rb,row){
            const a=scans[0].signals(grids[0],ta,pa,ra),b=scans[1].signals(grids[1],tb,pb,rb);
            return {...engine.carbon.frame({a,b,mix:-1},plan),bpmA:a.bpm,bpmB:b.bpm};
          }
          const ctx=new OfflineAudioContext(2,length,sr);
          const clock=new Proxy(ctx,{get(obj,key){
            if(key==='state')return 'running';
            const v=obj[key];return typeof v==='function'?v.bind(obj):v;
          }});
          const t=createLockedTransport(clock,evaluate,()=>{},engine);
          const {meter}=t.enablePerformance();
          await meter.ready;
          audio.forEach((b,d)=>t.load(d,b,grids[d]));
          if(!await t.play())throw Error('Play failed');
          const start=Math.round(t.stats.leadMs*sr/1000)-t.stats.rendered*(sr/100)+Math.floor(sr*.006);
          const pauses=Array.from({length:63},(_,i)=>ctx.suspend((i+1)/8));
          const result=ctx.startRendering();
          for(const pause of pauses) {
            await pause;
            t.pump();
            await ctx.resume();
          }
          const output=await result, stats=t.stats;
          t.dispose();
          expect(!stats.misses&&!stats.lateStarts&&stats.launches===1,'scheduling',stats);
          return [0,1].map(d=>output.getChannelData(d).subarray(start,start+7.5*sr));
        }
        const ref=await render(false), pcm=await render(true);
        const x=pcm[looped], y=pcm[other];
        // Hold the source clocks, features and all in-loop samples fixed.
        // Only a pulse 2–8 ms past the exclusive end differs in this take.
        const edited=[...buffers], end=(1+beats)*60/bpm[looped];
        edited[looped]=new AudioBuffer({length,sampleRate:sr,numberOfChannels:2});
        const signal=edited[looped].getChannelData(looped);
        signal.set(buffers[looped].getChannelData(looped));
        let injectedPeak=0;
        for(let i=Math.ceil(sr*(end+.002));i<sr*(end+.008);i++){
          const u=(i/sr-end-.005)/.003;
          const pulse=.09*(1+Math.cos(Math.PI*u))*Math.sin(2*Math.PI*hz[looped]*i/sr);
          injectedPeak=Math.max(injectedPeak,Math.abs(pulse));
          signal[i]+=pulse;
        }
        const changed=await render(true,edited);
        let spill=0;
        for(let i=0;i<x.length;i++)spill=Math.max(spill,Math.abs(changed[looped][i]-x[i]));
        expect(injectedPeak>.1&&spill<1e-6,'post-loop bleed',{looped,beats,injectedPeak,spill});
        const rms=(z,start,n)=>{
          let sum=0;
          for(let i=start;i<start+n;i++) sum+=z[i]*z[i];
          return Math.sqrt(sum/n);
        };
        // Measure the centre of each above-threshold burst using 2 ms hops.
        const baseline=rms(x,.35*sr,.1*sr);
        function findMarkers(signal){
          const out=[];
          let begin=null;
          for(let n=.32*sr;n<signal.length-.01*sr;n+=.002*sr){
            const high=rms(signal,n-.005*sr,.01*sr)>baseline*1.9;
            if(high && begin===null)begin=n;
            if(!high && begin!==null){out.push((begin+n)/2/sr); begin=null;}
          }
          return out;
        }
        const control=findMarkers(ref[looped]), hits=findMarkers(x);
        const first=marker*60/bpm[0];
        const expected=Math.ceil((7.5-first)/period);
        const timing={count:hits.length,first:hits[0],last:hits.at(-1),expectedPeriod:period,
          meanPeriod:(hits.at(-1)-hits[0])/(hits.length-1),
          maxOffsetMs:1000*Math.max(...hits.map((t,i)=>Math.abs(t-first-i*period)))};
        expect(control.length===1&&hits.length===expected&&timing.maxOffsetMs<15&&
               Math.abs(timing.meanPeriod-period)<.001,'period',{control,hits,timing});
        // Use positive crossings for an independent pitch estimate on both
        // channels, keeping the loop carrier away from its overlap region.
        function cents(z,d,start,end){
          let first,last,count=0;
          for(let n=Math.round(start*sr);n<Math.round(end*sr);n++){
            if(z[n]<=0&&z[n+1]>0){
              last=n-z[n]/(z[n+1]-z[n]);
              if(!count++)first=last;
            }
          }
          return 1200*Math.log2((count-1)*sr/(last-first)/hz[d]);
        }
        const pitch={otherCents:cents(y,other,.4,7.4),loopMaxCents:0};
        let minLoopRms=Infinity,minOtherRms=Infinity,maxSeamStep=0,otherError=0;
        for(let n=.3*sr;n<x.length;n++)otherError=Math.max(otherError,Math.abs(y[n]-ref[other][n]));
        for(let n=.3*sr;n<x.length-.01*sr;n+=.002*sr)
          minOtherRms=Math.min(minOtherRms,rms(y,n,.01*sr));
        for(let t=.5;t+period<7.46;t+=period){
          pitch.loopMaxCents=Math.max(pitch.loopMaxCents,Math.abs(cents(x,looped,t+.055,t+period-.025)));
          const seam=Math.round((t+period)*sr);
          for(let n=seam-.02*sr;n<seam+.04*sr;n++){
            maxSeamStep=Math.max(maxSeamStep,Math.abs(x[n]-x[n-1]));
            if(n%48===0)minLoopRms=Math.min(minLoopRms,rms(x,n,.01*sr));
          }
        }
        const continuity={minLoopRmsRatio:minLoopRms/baseline,
          minOtherRmsRatio:minOtherRms/rms(ref[other],.35*sr,.1*sr),
          maxStepRatio:maxSeamStep/(baseline*Math.SQRT2*2*Math.PI*hz[looped]/sr),otherError};
        expect(Math.abs(pitch.otherCents)<4&&pitch.loopMaxCents<8,'pitch',pitch);
        expect(continuity.minLoopRmsRatio>.35&&continuity.minOtherRmsRatio>.8&&
          continuity.maxStepRatio<1.5&&otherError<2e-6,'continuity',continuity);
        return {deck:looped?'B':'A',beats,timing,pitch,continuity,injectedPeak,spill};
      }
      return {sampleRate:sr,bpm,hz,secondsMeasured:7.5,runs:[await probe(0,.5),await probe(1,2)]};
    }""", score)
    report.update(playerSHA256=hashlib.sha256(player).hexdigest(),errors=errors,chromium=browser.version)
assert not errors, errors
result=json.dumps(report,indent=2,allow_nan=False)+'\n'
(root / 'evidence').mkdir(exist_ok=True)
(root / 'evidence/conductor-cue-loops.json').write_text(result)
print(result)
