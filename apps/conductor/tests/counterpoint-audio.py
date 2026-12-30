"""Measure Counterpoint in the locked stereo output, offline and muted.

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
# unequal trims, an off-centre mix key and a single observable sidechain.
example = (root / 'Counterpoint.mleko').read_text()
rules = '\n'.join(re.findall(r'^ *stem\(.*\)$', example, re.MULTILINE))
rules = rules.replace('dawn.vocals, gain: 1,', 'dawn.vocals, gain: 0.8,')
source = '''score "Meter" {
  source dawn : Deck = local(ink: ice, trim: 0.85, tempo: 120bpm, origin: 0ms)
  source dusk : Deck = local(ink: peach, trim: 0.73, tempo: 120bpm, origin: 0ms)
  carbon(master: dawn, cycle: 4beat) {
    lock(dusk, to: dawn, pitch: preserve, offset: 0beat, enabled: true)
    at(0beat, mix: 0.2, pull: 0.54, scatter: 0.12)
''' + rules + '''
    sidechain(dusk.drums, by: dawn.vocals, depth: 0.625)
    counterpoint(enabled: true)
    scene(0beat, fade: 0.6beat, vocals: dawn, drums: dusk, bass: both, harmony: rest)
    scene(2beat, fade: 0.4beat, vocals: dusk, drums: dusk, bass: dawn, harmony: both)
  }
}'''
edited = re.sub(r'vocals: \w+, drums: dusk, bass: \w+, harmony: \w+',
                'vocals: rest, drums: dawn, bass: dusk, harmony: both', source)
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
      const sr=48000, frequencies=[370,830,1090,1610], amplitude=.025, length=6*sr;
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
      const splits=lanes.map(lane=>({
        parts:tones.map(t=>({left:silence,right:silence,[lane]:t})),
        at:()=>[.75,.5,.5,.5]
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
        if(!p.ok || !p.counterpoint?.enabled)throw Error(p.message||'Expected Counterpoint');
        return p;
      }
      async function render(solo=null){
        let plan=compile(source);
        const grids=scans.map((s,d)=>s.gridFor(plan.decks[d],plan));
        const evaluate=(ta,tb,pa,pb,ra,rb)=>{
          const a=scans[0].signals(grids[0],ta,pa,ra),b=scans[1].signals(grids[1],tb,pb,rb);
          return {...engine.carbon.frame({a,b,mix:-1},plan),bpmA:a.bpm,bpmB:b.bpm};
        };
        const seconds=solo===null?4:1, context=new OfflineAudioContext(2,sr*seconds,sr);
        const clock=new Proxy(context,{get(target,key){
          if(key==='state')return 'running';
          const value=target[key];
          return typeof value==='function'?value.bind(target):value;
        }});
        const t=createLockedTransport(clock,evaluate,()=>{},engine);
        buffers.forEach((b,d)=>t.load(d,b,grids[d],splits[d]));
        await t.play(solo);
        let launch,edit,clockChecks=0;
        const pauses=Array.from({length:seconds*8-1},(_,i)=>context.suspend((i+1)/8));
        const rendered=context.startRendering();
        for(const [i,pause] of pauses.entries()){
          await pause;
          t.pump();
          const row=t.rowAt(), frame=Math.round(context.currentTime*sr);
          launch??=frame-Math.round(sr*(solo===1?row.timeB:row.timeA));
          if(solo===null){
            if(row.reason!=='locked'||[row.timeA,row.timeB].some(s=>Math.abs(s*sr+launch-frame)>1e-5))
              throw Error('Clock drift');
            clockChecks++;
            if(i+1===21){
              const before=JSON.stringify([row,t.stats]);
              plan=compile(edited);
              t.configure(plan,grids);
              if(JSON.stringify([t.rowAt(),t.stats])!==before)throw Error('Scene edit moved or refilled the queue');
              edit=frame-launch;
            }
          }
          await context.resume();
        }
        const output=await rendered,stats=t.stats;
        t.pause();
        const pcm=lanes.map((_,d)=>output.getChannelData(d).subarray(launch+latency));
        if(stats.misses||pcm.some(x=>!x.every(Number.isFinite)))throw Error('Invalid render');
        return {pcm,launch,edit,stats,clockChecks};
      }

      const {pcm,launch,edit,stats,clockChecks}=await render();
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
      const windows=[.4,1.4,2.35,3.4].map(time=>({time,gains:measure(pcm,time)}));
      const solos=[];
      for(let deck=0;deck<2;deck++)solos.push(measure((await render(deck)).pcm,.4));

      // Independent sample reference. The transport schedules gains at
      // 100 Hz and Web Audio interpolates between adjacent gain events.
      const both=Math.SQRT1_2;
      function gains(angle){
        // A → B voice, sidechain on B drums, shared → A bass and
        // silent → shared harmony. The wrap traverses these in reverse.
        const a=.8*Math.cos(angle),b=Math.sin(angle),bass=Math.PI/4-angle/2;
        return [a,0,Math.cos(bass),both*b,b,1-.625*.75*a,Math.sin(bass),both*b];
      }
      const first=gains(0),second=gains(Math.PI/2),after=[0,1,0,both,0,0,1,both];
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
      function fade(start,duration,reverse){
        return compare(reverse?'cycle wrap':'exchange',start,start+duration,hop,j=>{
          const t=j/duration,angle=t*t*(3-2*t)*Math.PI/2;
          return gains(reverse?Math.PI/2-angle:angle);
        });
      }
      const checks=[
        compare('first',.3*sr,sr,hop,()=>first),
        fade(sr,.2*sr,false),
        compare('second',1.2*sr,2*sr,hop,()=>second),
        fade(2*sr,.3*sr,true),
        compare('before edit',Math.round(2.3*sr),edit,hop,()=>first),
        compare('live edit',edit,edit+ramp,ramp,j=>j?after:first),
        compare('through next scene',edit+ramp,pcm[0].length,hop,()=>after)
      ];
      return {sampleRate:sr,roles:["vocals","drums","bass","harmony"],frequencies,latency,launch,edit,ramp,stats,clockChecks,windows,solos,checks};
    }""", [binary, source, edited])
    report['chromium'] = browser.version
print(json.dumps(report, indent=2))
assert not errors, errors
assert report['launch'] > 0 and report['latency'] >= 0
assert report['clockChecks'] == 31
for check in report['checks']:
    assert check['peak'] < 2e-6, check
for window, expected in zip(report['windows'], [.625, 1, .625, 0], strict=True):
    assert abs(window['gains'][5] - expected) < 2e-6, window
for solo, expected in zip(report['solos'], [[.8, 1, 1, 1, 0, 0, 0, 0], [0, 0, 0, 0, 1, 1, 1, 1]], strict=True):
    assert max(abs(x-y) for x, y in zip(solo, expected, strict=True)) < 2e-6, solo
path = root / 'evidence/counterpoint-audio.json'
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
