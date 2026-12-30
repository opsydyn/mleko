"""Measure Conductor in the locked stereo output, offline and muted.

Feed known isolated test tones into the production stem buses. The left
channel carries dawn and the right carries dusk, with one frequency per role.
This tests the mixer independently of the source separator's accuracy.
"""
import base64
import json
from pathlib import Path
import re
import shutil

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
imports = re.compile(r"^import .* from '([.][^']+)';$", re.MULTILINE)
modules = {}


def include(path):
    path = path.resolve()
    if path in modules:
        return
    assert path.is_relative_to(root / 'src')
    code = path.read_text()
    for name in imports.findall(code):
        include(path.parent / name)
    modules[path] = re.sub('^export ', '', imports.sub('', code), flags=re.MULTILINE)


include(root / 'src/engine.mjs')
include(root / 'src/carbon-locked.mjs')
binary = base64.b64encode((root / 'dist/mleko.wasm').read_bytes()).decode()
# Keep the example's eight lanes. Pin both grids, remove effects and use
# unequal trims and an off-centre mix key. Source labels and salience are
# controlled independently to give each decision an unambiguous oracle.
example = (root / 'Conductor.mleko').read_text()
rules = '\n'.join(re.findall(r'^ *stem\(.*\)$', example, re.MULTILINE))
source = '''score "Meter" {
  source dawn : Deck = local(ink: ice, trim: 0.85, tempo: 120bpm, origin: 0ms)
  source dusk : Deck = local(ink: peach, trim: 0.73, tempo: 120bpm, origin: 0ms)
  carbon(master: dawn, cycle: 4beat) {
    lock(dusk, to: dawn, pitch: preserve, offset: 0beat, enabled: true)
    at(0beat, mix: 0.2, pull: 0.54, scatter: 0.12)
''' + rules + '''
    counterpoint(enabled: true)
    scene(0beat, fade: 0beat, vocals: rest, drums: dawn, bass: dusk, harmony: both)
    conduct(every: 2beat, fade: 0.5beat, confidence: 0.65, enabled: true)
    arrange(flow, priority: 0, vocals: auto, drums: dusk, bass: both, harmony: rest)
    arrange(buildup, priority: 0.4, vocals: focus, drums: other, bass: focus, harmony: both)
    arrange(drop, priority: 1, vocals: focus, drums: focus, bass: other, harmony: rest)
    arrange(breakdown, priority: 0.65, vocals: other, drums: rest, bass: focus, harmony: focus)
  }
}'''
edited = source.replace('confidence: 0.65, enabled: true','confidence: 0.65, enabled: false')
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    # Advance the rolling queue from the offline context's clock.
    page.evaluate('window.setInterval = () => 0')
    page.add_script_tag(content='\n'.join(modules.values()))
    report = page.evaluate(r"""async ([binary,source,edited])=>{
      const engine=await makeEngine(Uint8Array.from(atob(binary),c=>c.charCodeAt(0)),{events:[],kicks:[]});
      const sr=48000, frequencies=[370,830,1090,1610], amplitude=.025, length=8*sr;
      const lanes=['left','right'], trims=[.85,.73];
      const tones=frequencies.map(hz=>Float32Array.from({length},(_,k)=>
        k<sr/4?0:amplitude*Math.sin(2*Math.PI*hz*k/sr)));
      const buffers=lanes.map((lane,d)=>{
        const buffer=new AudioBuffer({length,sampleRate:sr,numberOfChannels:2});
        const channel=buffer.getChannelData(d);
        for(const tone of tones)for(let k=0;k<length;k++)channel[k]+=tone[k];
        return buffer;
      });
      const scans=await Promise.all(buffers.map((b,d)=>engine.scanDeck(d,b)));
      const silence=new Float32Array(length);
      // Auto vocals should follow A initially and B when flow returns,
      // although the rule and the underlying static scene never change.
      const splits=lanes.map((lane,d)=>({
        parts:tones.map(t=>({left:silence,right:silence,[lane]:t})),
        at:time=>[(time<2.5)===(d===0) ? .92 : .03,.55,.4,.6]
      }));

      // Measure lookahead and makeup through the real safety stage alone.
      const ctx=new OfflineAudioContext(2,sr,sr), pulse=ctx.createBufferSource();
      pulse.buffer=ctx.createBuffer(2,sr,sr);
      pulse.buffer.getChannelData(0)[sr/2]=.25;
      pulse.connect(createCarbonOutput(ctx).master);
      pulse.start(0);
      const calibration=(await ctx.startRendering()).getChannelData(0);
      const latency=calibration.findIndex(v=>v>.001)-sr/2;
      const scale=trims.map(trim=>trim*calibration[sr/2+latency]/.25);
      function compile(text){
        const p=engine.compile(text);
        if(!p.ok || !p.counterpoint?.enabled || !p.conduct)throw Error(p.message||'Expected Conductor');
        return p;
      }
      async function render(solo=null){
        let plan=compile(source);
        // Section edges deliberately precede the decision grid. At beat 2
        // a weak B drop cannot outrank a confident buildup, then a strong
        // B drop wins at beat 4. A takes the focus back on its own drop.
        const marker=(kind,time,end,confidence=.9)=>({kind,time,end,beat:time*2,confidence});
        const sections=[
          [marker('buildup',.87,2.87),marker('drop',3.87,4.87)],
          [marker('drop',.87,1.87,.62),marker('drop',1.87,2.87),marker('breakdown',2.87,4.87)]
        ];
        const grids=scans.map((s,d)=>({...s.gridFor(plan.decks[d],plan),
          sections:sections[d],performance:sections[d],markers:sections[d]}));
        const evaluate=(ta,tb,pa,pb,ra,rb)=>{
          const a=scans[0].signals(grids[0],ta,pa,ra),b=scans[1].signals(grids[1],tb,pb,rb);
          return {...engine.carbon.frame({a,b,mix:-1},plan),bpmA:a.bpm,bpmB:b.bpm};
        };
        const seconds=solo===null?6:1, context=new OfflineAudioContext(2,sr*seconds,sr);
        const clock=new Proxy(context,{get(target,key){
          if(key==='state')return 'running';
          const value=target[key];
          return typeof value==='function'?value.bind(target):value;
        }});
        const t=createLockedTransport(clock,evaluate,()=>{},engine);
        buffers.forEach((b,d)=>t.load(d,b,grids[d],splits[d]));
        await t.play(solo);
        let launch,edit,clockChecks=0;
        const choices=[];
        const pauses=Array.from({length:seconds*8-1},(_,i)=>context.suspend((i+1)/8));
        const rendered=context.startRendering();
        for(const [i,pause] of pauses.entries()){
          await pause;
          t.pump();
          const row=t.rowAt(), frame=Math.round(context.currentTime*sr);
          launch??=frame-Math.round(sr*(solo===1?row.timeB:row.timeA));
          const {conductor:c}=t.stemSignals(row.timeA,row.timeB,row.playA,row.playB,row);
          if(solo!==null || !plan.conduct.enabled){
            if(c)throw Error('Conductor applied while solo or bypassed');
          }else{
            if(!c)throw Error('Missing live decision');
            if(choices.at(-1)?.at!==c.at)choices.push({
              at:c.at,section:c.section,focus:c.focus,sources:c.sources
            });
          }
          if(solo===null){
            if(row.reason!=='locked'||[row.timeA,row.timeB].some(s=>Math.abs(s*sr+launch-frame)>1e-5))
              throw Error('Clock drift');
            clockChecks++;
            if(i+1===45){
              const cursor=()=>[t.rowAt().timeA,t.rowAt().timeB,t.rowAt().shift,t.stats];
              const before=JSON.stringify(cursor());
              plan=compile(edited);
              t.configure(plan,grids);
              if(JSON.stringify(cursor())!==before)throw Error('Bypass moved or refilled the queue');
              edit=frame-launch;
            }
          }
          await context.resume();
        }
        const output=await rendered,stats=t.stats;
        t.pause();
        const pcm=lanes.map((_,d)=>output.getChannelData(d).subarray(launch+latency));
        if(stats.misses||pcm.some(x=>!x.every(Number.isFinite)))throw Error('Invalid render');
        return {pcm,launch,edit,stats,clockChecks,choices};
      }

      const {pcm,launch,edit,stats,clockChecks,choices}=await render();
      // Recover each steady-state gain from 100 ms of output. The carrier
      // frequencies occupy distinct integer bins over that window.
      function measure(channels,time){
        const start=Math.round(sr*time),count=sr/10;
        return channels.flatMap((x,d)=>tones.map(t=>{
          let sum=0;
          for(let k=start;k<start+count;k++)sum+=x[k]*t[k];
          return 2*sum/(count*amplitude**2*scale[d]);
        }));
      }
      const windows=[.4,1.4,2.4,3.4,4.4,5.4,5.65].map(time=>({time,gains:measure(pcm,time)}));
      const solos=[];
      for(let deck=0;deck<2;deck++)solos.push(measure((await render(deck)).pcm,.4));

      // Independent sample reference. The transport schedules gains at
      // 100 Hz and Web Audio interpolates between adjacent gain events.
      const target=[
        [0,1,2,3], // Auto voice A
        [0,1,0,2], // Buildup A
        [1,1,0,3], // Drop B
        [0,3,1,1], // Breakdown B
        [0,0,1,3], // Drop A
        [1,1,2,3], // Auto voice B
        [3,0,1,2]  // Bypass to the static scene
      ];
      function gains(a,b,t){
        const angle=[0,Math.PI/2,Math.PI/4],out=[];
        for(let k=0;k<4;k++){
          const x=angle[a[k]],y=angle[b[k]];
          const power=x==null?(y==null?0:Math.sin(t*Math.PI/2)):y==null?Math.cos(t*Math.PI/2):1;
          const pan=(x??y??0)*(1-t)+(y??x??0)*t;
          out[k]=power*Math.cos(pan);
          out[k+4]=power*Math.sin(pan);
        }
        return out;
      }
      const steady=target.map(row=>gains(row,row,1));
      const ramp=Math.round(sr*.014), hop=sr/100;
      function compare(name,start,end,step,curve){
        let peak=0;
        for(let pos=start;pos<end;pos+=step){
          const a=curve(pos-start),b=curve(pos-start+step);
          for(let d=0;d<2;d++)for(let k=pos;k<Math.min(pos+step,end);k++){
            let expected=0;
            for(let j=0;j<4;j++){
              const i=4*d+j;
              expected+=tones[j][k]*(a[i]+(b[i]-a[i])*(k-pos)/step);
            }
            peak=Math.max(peak,Math.abs(pcm[d][k]-expected*scale[d]));
          }
        }
        return {name,start,end,peak};
      }
      const checks=[compare('flow',.3*sr,sr,hop,()=>steady[0])];
      const names=['buildup A','drop B','breakdown B','drop A','return to flow'];
      for(let i=1;i<=5;i++){
        const start=i*sr,duration=sr/4;
        checks.push(compare('fade to '+names[i-1],start,start+duration,hop,j=>{
          const u=j/duration;
          return gains(target[i-1],target[i],u*u*(3-2*u));
        }));
        checks.push(compare(names[i-1],start+duration,i===5?edit:start+sr,hop,()=>steady[i]));
      }
      checks.push(compare('bypass',edit,edit+ramp,ramp,j=>steady[j?6:5]));
      checks.push(compare('static scene',edit+ramp,pcm[0].length,hop,()=>steady[6]));
      return {sampleRate:sr,roles:["vocals","drums","bass","harmony"],frequencies,latency,launch,
        edit,ramp,stats,clockChecks,choices,target,windows,solos,checks};
    }""", [binary, source, edited])
    report['chromium'] = browser.version
print(json.dumps(report, indent=2))
assert not errors, errors
assert report['launch'] > 0 and report['latency'] >= 0
assert report['clockChecks'] == 47
assert [d['at'] for d in report['choices']] == [0, 2, 4, 6, 8, 10]
assert [d['section'] for d in report['choices']] == ['flow','buildup','drop','breakdown','drop','flow']
assert [d['focus'] for d in report['choices'][1:5]] == [0,1,1,0]
assert [d['sources'] for d in report['choices']] == report['target'][:-1]
for check in report['checks']:
    assert check['peak'] < 2e-6, check
for window, row in zip(report['windows'], report['target'], strict=True):
    for index, measured in enumerate(window['gains']):
        source_id = row[index % 4]
        expected = 2**-.5 if source_id == 2 else int(source_id == index//4)
        assert abs(measured - expected) < 2e-6, (index, expected, measured)
for solo, expected in zip(report['solos'], [[1, 1, 1, 1, 0, 0, 0, 0], [0, 0, 0, 0, 1, 1, 1, 1]], strict=True):
    assert max(abs(x-y) for x, y in zip(solo, expected, strict=True)) < 2e-6, solo
path = root / 'evidence/conductor-audio.json'
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
