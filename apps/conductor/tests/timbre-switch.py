"""Sample-level A/B checks during a real two-deck Handoff pitch glide."""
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
# Remove feedback, ducking and bass EQ to keep the path linear. Leave all
# Timbre settings intact, with each deck isolated on its own physical channel.
source = (root / 'Timbre.mleko').read_text()
source = re.sub(r'^\s*(?:(?:echo|duck|cue|pair|pace|key)\(.*\)|on (?:dawn|dusk)\..*\})$',
                '', source, flags=re.MULTILINE)
source = re.sub(r'mix: [\d.]+', 'mix: 0.5', source)
source = re.sub(r'duration: \d+beat', 'duration: 8beat', source)
source = source.replace('bass: exchange', 'bass: blend')
source = source.replace('tempo: auto, origin: auto', 'tempo: 120bpm, origin: 0ms')
source = source.replace('    transition(dawn, to: dusk)', '''    cue(dawn.drop, at: 12beat)
    cue(dusk.drop, at: 16beat)
    key(dawn, at: 0beat, value: C_major)
    key(dusk, at: 0beat, value: D_major)
    transition(dawn, to: dusk)''')
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    # Advance the scheduler only while the offline clock is suspended.
    # A wall-time interval racing the accelerated renderer changes where
    # Web Audio processes its gain automation, despite identical input PCM.
    page.evaluate('window.setInterval = () => 0')
    page.add_script_tag(content='\n'.join(modules.values()))
    report = page.evaluate(r"""async ([binary,source])=>{
      const engine=await makeEngine(Uint8Array.from(atob(binary),c=>c.charCodeAt(0)),{events:[],kicks:[]});
      const sr=48000, seconds=7, ramp=Math.round(.018*sr);
      const off=source.replace(/(timbre\(.*?enabled: )true/,'$1false');
      const absent=source.replace(/^ *timbre\(.*\)$/m,'');
      const reference=[620,1300,2500], fundamentals=[90,90*2**(2/12)];
      // Static synthetic vocal resonances. Keep levels well below the
      // compressor threshold so a linear blend can be checked sample by sample.
      const audio=fundamentals.map((f0,d)=>{
        const b=new AudioBuffer({length:12*sr,sampleRate:sr,numberOfChannels:2});
        const x=b.getChannelData(d);
        for(let k=1;k*f0<3800;k++){
          const f=k*f0, w=2*Math.PI*f/sr;
          const gain=.009*(.15/k+reference.reduce((s,c,j)=>
            s+Math.exp(-.5*((f-c)/(105+j*24))**2),0));
          for(let i=0;i<x.length;i++)x[i]+=gain*Math.sin(i*w+.28*k*k);
        }
        return b;
      });
      const scans=await Promise.all(audio.map((b,d)=>engine.scanDeck(d,b)));
      // Measure compressor lookahead independently of the transport and the
      // switches, so the expected ramp is aligned without fitting the result.
      const test=new OfflineAudioContext(2,2400,sr), pulse=test.createBufferSource();
      pulse.buffer=test.createBuffer(2,2400,sr);
      pulse.buffer.getChannelData(0)[480]=.05;
      pulse.connect(createCarbonOutput(test).master); pulse.start(0);
      const latency=(await test.startRendering()).getChannelData(0).findIndex(v=>v>.001)-480;

      function compile(text){
        const plan=engine.compile(text);
        if(!plan.ok || plan.routes.length || plan.pace.length || plan.transition.bass!=='blend' ||
           plan.transition.duration!==8 || plan.harmony.keys.length!==2 ||
           plan.timbre?.enabled!==(text===absent?undefined:text===source))throw Error(JSON.stringify(plan));
        return plan;
      }
      async function render(text,toggle=false){
        let plan=compile(text);
        const grids=scans.map((s,d)=>s.gridFor(plan.decks[d],plan));
        const evaluate=(ta,tb,pa,pb,ra,rb,row)=>{
          const a=scans[0].signals(grids[0],ta,pa,ra),b=scans[1].signals(grids[1],tb,pb,rb);
          return {...engine.carbon.frame({a,b,mix:-1,handoff:row?.handoff},plan),bpmA:a.bpm,bpmB:b.bpm};
        };
        const ctx=new OfflineAudioContext(2,sr*seconds,sr);
        const clock=new Proxy(ctx,{get(context,key){
          if(key==='state')return 'running';
          const value=context[key];
          return typeof value==='function'?value.bind(context):value;
        }});
        const t=createLockedTransport(clock,evaluate,()=>{},engine);
        audio.forEach((b,d)=>t.load(d,b,grids[d]));
        await t.play();
        const pauses=[],rows=[],switches=[];
        function state(){
          const {timeA,timeB,handoff:h,harmony}=t.rowAt();
          return {timeA,timeB,progress:h.progress,phase:h.phase,leader:h.leader,
            shiftA:harmony.shiftA,shiftB:harmony.shiftB};
        }
        for(let i=1;i<seconds*8;i++)pauses.push(ctx.suspend(i/8));
        const rendered=ctx.startRendering();
        for(const [i,pause] of pauses.entries()){
          await pause;
          t.pump();
          if(toggle && [26,38].includes(i+1)){
            const before=state(),queued=t.stats;
            plan=compile(plan.timbre.enabled?off:source);
            t.configure(plan,grids);
            if(JSON.stringify(state())!==JSON.stringify(before) || JSON.stringify(queued)!==JSON.stringify(t.stats))
              throw Error('A/B switch changed the live clock or queue');
            switches.push({...before,enabled:plan.timbre.enabled,frame:Math.round(ctx.currentTime*sr)});
          }
          rows.push(state());
          await ctx.resume();
        }
        const out=await rendered,stats=t.stats;
        t.pause();
        const channels=[out.getChannelData(0),out.getChannelData(1)];
        if(stats.misses || channels.some(x=>!x.every(Number.isFinite)))throw Error('Invalid render');
        return {channels,stats,rows,switches};
      }
      const dry=await render(off), wet=await render(source), ab=await render(off,true), legacy=await render(absent);
      for(const r of [wet,ab,legacy])if(JSON.stringify(r.rows)!==JSON.stringify(dry.rows))
        throw Error('Divergent clock trajectories');
      const [start,stop]=ab.switches.map(e=>e.frame+latency);
      const meters=ab.channels.map((actual,d)=>{
        const x=dry.channels[d],y=wet.channels[d],old=legacy.channels[d];
        let dryPeak=0,wetPeak=0,legacyPeak=0,rampPeak=0,delta=0,signal=0,count=0;
        for(let i=0;i<x.length;i++){
          legacyPeak=Math.max(legacyPeak,Math.abs(x[i]-old[i]));
          if(i<start || i>=stop+ramp)dryPeak=Math.max(dryPeak,Math.abs(actual[i]-x[i]));
          else if(i>=start+ramp && i<stop){
            wetPeak=Math.max(wetPeak,Math.abs(actual[i]-y[i]));
            signal+=x[i]**2; delta+=(actual[i]-x[i])**2; count++;
          }else{
            const g=i<stop?(i-start)/ramp:1-(i-stop)/ramp;
            rampPeak=Math.max(rampPeak,Math.abs(actual[i]-(x[i]+g*(y[i]-x[i]))));
          }
        }
        return {dryPeak,wetPeak,legacyPeak,rampPeak,signalRms:Math.sqrt(signal/count),
          differenceRms:Math.sqrt(delta/count),differenceDbRelative:10*Math.log10(delta/signal)};
      });
      return {sampleRate:sr,seconds,fundamentals,resonancesHz:reference,outputLatencyFrames:latency,
        expectedRampFrames:ramp,switches:ab.switches,identicalClockSamples:ab.rows.length,
        finalClock:ab.rows.at(-1),stats:ab.stats,meters};
    }""", [binary, source])
    report['chromium'] = browser.version
assert not errors, errors
assert report['outputLatencyFrames'] >= 0, report
assert report['finalClock']['phase'] == 'landed' and report['finalClock']['leader'] == 1, report
switches = report['switches']
assert [s['enabled'] for s in switches] == [True, False]
assert 0 < switches[0]['progress'] < switches[1]['progress'] < 1, switches
for s in switches:
    assert s['phase'] == 'mixing' and 0 < s['shiftA'] < 2 and -2 < s['shiftB'] < 0, s
for m in report['meters']:
    assert m['signalRms'] > .001 and m['differenceRms'] > .0001, m
    assert max(m['dryPeak'], m['wetPeak'], m['legacyPeak']) < 1e-6, m
    assert m['rampPeak'] < 2e-6, m
path = root / 'evidence/timbre-switch.json'
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
print('Timbre A/B', report['meters'])
