"""Measure the packed pitch shifter on isolated 48 kHz calibration tones."""
import hashlib
import json
import math
from pathlib import Path
import re
import shutil

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
player = (root / 'dist/Carbon-Conductor.html').read_bytes()
html = player.decode()
# Use the actual functions and WASM from the delivered file, without starting
# its live audio context or UI. A test of a stale pre-tuning player must fail.
library = html[html.index('function createCarbonHandoff('):html.index('\nconst example=')]
binary = re.search(r'const engine=await makeEngine\(bytes\("([A-Za-z0-9+/=]+)"\)', html)[1]
rules = '\n'.join(re.findall(r'^ *stem\(.*\)$', (root / 'Conductor.mleko').read_text(), re.M))
assert len(rules.splitlines()) == 8
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    page.evaluate('window.setInterval = () => 0')
    page.add_script_tag(content=library)
    report = page.evaluate(r"""async ([binary,rules])=>{
      const engine=await makeEngine(Uint8Array.from(atob(binary),c=>c.charCodeAt(0)),{events:[],kicks:[]});
      const sr=48000,length=6*sr, frequencies=[440,660];
      const buffers=frequencies.map((hz,d)=>{
        const b=new AudioBuffer({length,numberOfChannels:2,sampleRate:sr});
        // Each source is audible on just one side of the final stereo bus.
        const x=b.getChannelData(d);
        for(let j=0;j<length;j++)x[j]=.04*Math.sin(2*Math.PI*hz*j/sr);
        return b;
      });
      const scans=await Promise.all(buffers.map((b,d)=>engine.scanDeck(d,b)));
      const z=new Float32Array(length);
      const parts=buffers.map((b,d)=>({
        parts:[{left:b.getChannelData(0),right:b.getChannelData(1)},...Array(3).fill({left:z,right:z})],
        at:()=>[.04,0,0,0]
      }));
      // Interpolate whole positive-going periods. Skip the first 350 ms
      // after each edit to exclude the transport lead, fade and attack.
      function measure(x,start){
        let first,last,count=0,sum=0;
        for(let j=start+sr*.35;j<start+sr*.95;j++){
          sum+=x[j]*x[j];
          if(x[j]<=0 && x[j+1]>0){
            const edge=j-x[j]/(x[j+1]-x[j]);
            first??=edge;last=edge;count++;
          }
        }
        if(!(sum>.0001 && count>50 && x.every(Number.isFinite)))throw Error('Invalid tone');
        return (count-1)*sr/(last-first);
      }
      async function run(leader,keys,offsets,steps){
        const names=['dawn','dusk'], master=names[leader], follower=names[1-leader];
        const plan=engine.compile(`score "Tune" {
          source dawn : Deck = local(ink: ice, trim: 0.8, tempo: 120bpm, origin: 0ms)
          source dusk : Deck = local(ink: peach, trim: 0.8, tempo: 120bpm, origin: 0ms)
          carbon(master: ${master}, cycle: 16beat) {
            lock(${follower}, to: ${master}, pitch: preserve, offset: 0beat, enabled: true)
            harmony(mode: exact, limit: 3st, confidence: 0.55, change: 4beat, enabled: true)
            key(dawn, at: 0beat, value: ${keys[0]}_major)
            key(dusk, at: 0beat, value: ${keys[1]}_major)
            at(0beat, mix: 0.5, pull: 0.54, scatter: 0.12)
${rules}
          }
        }`);
        if(!plan.ok||!plan.stems||plan.master!==leader)throw Error(plan.message||'Missing stems');
        const grids=scans.map((s,d)=>s.gridFor(plan.decks[d],plan));
        const evaluate=(ta,tb,pa,pb,ra,rb)=>{
          const a=scans[0].signals(grids[0],ta,pa,ra),b=scans[1].signals(grids[1],tb,pb,rb);
          return {...engine.carbon.frame({a,b,mix:-1},plan),bpmA:a.bpm,bpmB:b.bpm};
        };
        const ctx=new OfflineAudioContext(2,steps.length*sr,sr);
        const clock=new Proxy(ctx,{get(target,k){
          if(k==='state')return 'running';
          const v=target[k];
          return typeof v==='function'?v.bind(target):v;
        }});
        const t=createLockedTransport(clock,evaluate,()=>{},engine);
        buffers.forEach((b,d)=>t.load(d,b,grids[d],parts[d]));
        function apply(index){
          const {trim,speed}=steps[index];
          if(t.state(leader).speed!==speed)t.setRate(leader,speed);
          trim.forEach((value,d)=>{
            if(t.state(d).tune!==value)t.setTune(d,value);
            if(t.state(d).tune!==value||t.state(leader).speed!==speed)throw Error('Coupled pitch and tempo');
          });
        }
        apply(0);
        await t.play();
        const checks=steps.map(s=>({...s,clockChecks:0}));
        const stops=Array.from({length:steps.length*8-1},(_,i)=>ctx.suspend((i+1)/8));
        const rendering=ctx.startRendering();
        let previous;
        for(const [i,promise] of stops.entries()){
          await promise;
          t.pump();
          const sec=Math.floor((i+1)/8), step=checks[sec], pos=(i+1)%8;
          if(!pos)apply(sec);
          if(pos===1){
            // Compare to where the uninterrupted output would be at the
            // crossfade, including its 110 ms queue lead. Even the smallest
            // step should advance playback when nudging forwards.
            const before=t.state(leader,ctx.currentTime+.110).time;
            const seconds=(sec%2===0?1:-1)*1.8/960;
            t.nudge(leader,seconds);
            step.nudgeSeconds=t.state(leader).time-before;
            if(Math.abs(step.nudgeSeconds-seconds)>1e-7)throw Error('Incorrect live nudge');
          }
          if(pos>=3){
            const row=t.rowAt(), perf=t.performanceKeys(row.harmony);
            if(row.reason!=='locked'||Math.abs(row.timeA-row.timeB)>1e-7)throw Error('Lost lock');
            for(const [d,key] of ['A','B'].entries()){
              const effective=Math.min(6,Math.max(-6,step.trim[d]+offsets[d]));
              if(row.harmony['shift'+key]!==offsets[d] || perf['shift'+key]!==effective ||
                 t.state(d).tune!==step.trim[d] || Math.abs(row['rate'+key]-step.speed)>1e-7)
                throw Error('Bad independent offset or speed '+key);
              if(pos>3&&Math.abs((row['time'+key]-previous.row['time'+key])-
                  (ctx.currentTime-previous.t)*step.speed)>1e-6)throw Error('Incorrect source time');
            }
            previous={row,t:ctx.currentTime};
            step.clockChecks++;
          }
          await ctx.resume();
        }
        const out=await rendering,stats=t.stats;
        t.pause();
        for(const [k,step] of checks.entries()){
          step.measuredHz=frequencies.map((_,d)=>measure(out.getChannelData(d),k*sr));
        }
        return {leader:'AB'[leader],keys,offsets,checks,stats};
      }
      const runs=[
        await run(0,['C','C'],[0,0],[
          {trim:[0,0],speed:1},{trim:[1.25,0],speed:1},{trim:[1.25,-.75],speed:1},
          {trim:[1.25,-.75],speed:1.08}
        ]),
        await run(0,['C','D'],[0,-2],[{trim:[-.5,-5.25],speed:.94}]),
        await run(1,['C','D'],[2,0],[{trim:[5.25,.5],speed:1.04}])
      ];
      return {sampleRate:sr,frequencies,runs};
    }""", [binary, rules])
    report['chromium'] = browser.version
assert not errors, errors
report.update(playerSHA256=hashlib.sha256(player).hexdigest(), errors=errors)
deviations = []
for run in report['runs']:
    assert run['stats']['misses'] == 0
    for step in run['checks']:
        assert step['clockChecks'] == 5
        shift = [max(-6, min(6, a+b)) for a,b in zip(run['offsets'], step['trim'], strict=True)]
        target = [f*2**(st/12) for f,st in zip(report['frequencies'], shift, strict=True)]
        cents = [1200*math.log2(obs/hz) for obs,hz in zip(step['measuredHz'], target, strict=True)]
        step.update(semitones=shift, expectedHz=target, centsError=cents)
        deviations.extend(map(abs, cents))
        assert max(map(abs,cents)) < 2, step
report['maxAbsCents'] = max(deviations)
path = root / 'evidence/conductor-tune.json'
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
print(f"Pitch passed {len(deviations)} measurements at 48 kHz, max error {max(deviations):.4f} cents")
