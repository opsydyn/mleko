"""Check the output, gain ramps and clock of two actual Web Audio decks."""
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
include(root / 'src/carbon-editor.mjs')
binary = base64.b64encode((root / 'dist/mleko.wasm').read_bytes()).decode()
probes = re.sub('^export ', '', (root/'tools/stems-probes.mjs').read_text(), flags=re.MULTILINE)
# Keep the example's actual stem rules, but pin the two decks to the same
# grid. Remove echo, ducking, bass exchange and other gain automation.
rules = '\n'.join(re.findall(r'^ *stem\(.*\)$', (root/'Stems.mleko').read_text(), re.MULTILINE))
source = '''score "Meter" {
  source dawn : Deck = local(ink: ice, trim: 0.92, tempo: 120bpm, origin: 0ms)
  source dusk : Deck = local(ink: peach, trim: 0.92, tempo: 120bpm, origin: 0ms)
  carbon(master: dawn, cycle: 16beat) {
    lock(dusk, to: dawn, pitch: preserve, offset: 0beat, enabled: true)
    harmony(mode: exact, limit: 3st, confidence: 0.55, change: 4beat, enabled: true)
    key(dawn, at: 0beat, value: C_major)
    key(dusk, at: 0beat, value: C_major)
    timbre(formants: 0.85, bass: 0.9, transients: 0.8, enabled: true)
    at(0beat, mix: 0.5, pull: 0.54, scatter: 0.12)
''' + rules + '''
  }
}'''
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    # Pump from the offline context's clock, never a wall-time interval.
    page.evaluate('window.setInterval = () => 0')
    page.add_script_tag(content='\n'.join(modules.values())+'\n'+probes)
    report = page.evaluate(r"""async ([binary,source,rules])=>{
      const engine=await makeEngine(Uint8Array.from(atob(binary),c=>c.charCodeAt(0)),{events:[],kicks:[]});
      const sr=48000,seconds=4,samples=sr*seconds;
      // A is identical in L and R. B is present only in R. The two deck
      // contributions are independently observable as L and R-L. Keep all
      // samples below the compressor threshold, including the noise bursts.
      const test=probes({mono:true,seconds:6});
      const buffers=[0,1].map(d=>{
        const b=new AudioBuffer({length:test.buffer.length,numberOfChannels:2,sampleRate:sr});
        const x=d?test.sources[3].right:test.buffer.getChannelData(0);
        // Start in silence while the compressor's automatic gain settles.
        // Legacy and stem transports use different launch lookahead.
        const y=x.map((v,j)=>j<.25*sr?0:v*.35);
        b.copyToChannel(y,1);
        if(!d)b.copyToChannel(y,0);
        return b;
      });
      const scans=await Promise.all(buffers.map((b,d)=>engine.scanDeck(d,b)));
      const parts=await Promise.all(buffers.map((b,d)=>engine.splitDeck(d,b)));
      // Measure output lookahead and stationary makeup gain separately.
      const ctx=new OfflineAudioContext(2,sr,sr), pulse=ctx.createBufferSource();
      pulse.buffer=ctx.createBuffer(2,sr,sr);
      pulse.buffer.getChannelData(0)[24000]=.25;
      pulse.connect(createCarbonOutput(ctx).master);
      pulse.start(0);
      const testOut=(await ctx.startRendering()).getChannelData(0);
      const latency=testOut.findIndex(v=>v>.001)-24000;
      const makeup=testOut[24000+latency]/(.25*.72);
      const toggle=(i,patch,s=source)=>carbonSyntax(s).setStem(i,patch);
      const side=carbonSyntax(source).setSidechain(7,0,.9);
      const events=[
        [4,'bass solo',toggle(2,{solo:true})],
        [8,'muted solo',toggle(2,{mute:true,solo:true})],
        [12,'bass trim',toggle(2,{solo:true,gain:.35})],
        [16,'A vocals duck B harmony',side],
        [20,'muted sender',toggle(0,{mute:true},side)],
        [24,'vocal solo with sidechain',toggle(0,{solo:true},side)],
        [28,'unity',source]
      ];
      function compile(text){
        const p=engine.compile(text);
        if(!p.ok)throw Error(p.message);
        return p;
      }
      async function render(text,edits=false,duration=seconds){
        let plan=compile(text);
        if(edits && plan.stems?.filter(v=>v.declared).length!==8)throw Error('Missing stem rules');
        const grids=scans.map((s,d)=>s.gridFor(plan.decks[d],plan));
        const evaluate=(ta,tb,pa,pb,ra,rb,row)=>{
          const a=scans[0].signals(grids[0],ta,pa,ra),b=scans[1].signals(grids[1],tb,pb,rb);
          return {...engine.carbon.frame({a,b,mix:-1,handoff:row?.handoff},plan),bpmA:a.bpm,bpmB:b.bpm};
        };
        const context=new OfflineAudioContext(2,sr*duration,sr);
        const clock=new Proxy(context,{get(target,key){
          if(key==='state')return 'running';
          const value=target[key];
          return typeof value==='function'?value.bind(target):value;
        }});
        const t=createLockedTransport(clock,evaluate,()=>{},engine);
        buffers.forEach((b,d)=>t.load(d,b,grids[d],parts[d]));
        await t.play();
        const rows=[],pauses=[],changes=[];
        let launch;
        function state(){
          const r=t.rowAt();
          return [r.timeA,r.timeB,r.rateA,r.rateB,r.reason,r.harmony?.shiftB];
        }
        const f=evaluate(0,0,true,true,1,1,t.rowAt()),scale=[f.gainA*t.volume*makeup,f.gainB*t.volume*makeup];
        for(let i=1;i<duration*8;i++)pauses.push(context.suspend(i/8));
        const rendered=context.startRendering();
        for(const [i,pause] of pauses.entries()){
          await pause;
          t.pump();
          if(i===1)launch=Math.round((context.currentTime-t.rowAt().timeA)*sr);
          const event=edits && events.find(e=>e[0]===i+1);
          if(event){
            const before=state(),stats=t.stats;
            plan=compile(event[2]);
            t.configure(plan,grids);
            if(JSON.stringify(state())!==JSON.stringify(before) || JSON.stringify(t.stats)!==JSON.stringify(stats))
              throw Error('Live edit changed the clock or queue');
            const {timeA,timeB}=t.rowAt(),signals=t.stemSignals(timeA,timeB,true,true);
            changes.push({name:event[1],frame:Math.round(context.currentTime*sr),timeA,timeB,
              gainA:signals.gains.slice(0,4),harmonyB:signals.gains[7]});
          }
          rows.push(state());
          await context.resume();
        }
        const out=await rendered,stats=t.stats;
        t.pause();
        const channels=[out.getChannelData(0),out.getChannelData(1)];
        if(stats.misses || channels.some(x=>!x.every(Number.isFinite)))throw Error('Invalid render');
        return {channels,stats,rows,changes,scale,launch};
      }

      const legacy=source.replace(rules,'');
      const tune=s=>s.replace('key(dusk, at: 0beat, value: C_major)','key(dusk, at: 0beat, value: D_major)');
      const dry=await render(legacy),neutral=await render(source),live=await render(source,true);
      const raised=await render(tune(legacy),false,1.5),layered=await render(tune(source),false,1.5);
      function nullPeak(a,b){
        // Different lead times on stem and legacy launches. Align by
        // the transport's own playhead, without fitting the waveform.
        for(let j=0;j<a.rows.length;j++){
          const x=a.rows[j],y=b.rows[j];
          if(Math.abs((x[0]-y[0])*sr+a.launch-b.launch)>1e-5 ||
            Math.abs((x[1]-y[1])*sr+a.launch-b.launch)>1e-5 ||
            JSON.stringify(x.slice(2))!==JSON.stringify(y.slice(2)))throw Error('Clock trajectory changed');
        }
        let peak=0;
        a.channels.forEach((channel,d)=>{
          const length=channel.length-Math.max(a.launch,b.launch);
          for(let j=0;j<length;j++){
            const err=Math.abs(channel[j+a.launch]-b.channels[d][j+b.launch]);
            peak=Math.max(peak,err);
          }
        });
        return peak;
      }
      if(JSON.stringify(live.rows)!==JSON.stringify(neutral.rows))throw Error('Clock drift during stem edits');
      const launch=live.launch;
      const first=launch+latency;
      const [left,right]=live.channels;
      const [a,b]=parts.map(p=>p.parts);
      // Compare the live stereo render to separately accumulated source
      // samples, including the actual measured vocal level at source time.
      const windows=live.changes.map(({name,frame},i)=>{
        const start=frame+latency+Math.round(.04*sr);
        const stop=(live.changes[i+1]?.frame??samples)-32;
        let peakA=0,peakB=0,energyA=0,energyB=0,reference=0;
        for(let j=start;j<stop;j++){
          const k=j-first;
          const voice=a[0].left[k],bass=a[2].left[k];
          const full=buffers[0].getChannelData(0)[k];
          const expectedA=[bass,0,bass*.35,full,full-voice,voice,full][i]*live.scale[0];
          const level=i===3||i===5?parts[0].at(k/sr)[0]:0;
          const original=buffers[1].getChannelData(1)[k]*live.scale[1];
          const expectedB=original-b[3].right[k]*live.scale[1]*.9*level;
          const x=left[j],y=right[j]-x;
          energyA+=x*x;energyB+=y*y;reference+=original*original;
          peakA=Math.max(peakA,Math.abs(x-expectedA));
          peakB=Math.max(peakB,Math.abs(y-expectedB));
        }
        return {name,peakErrorA:peakA,peakErrorB:peakB,
          rmsA:Math.sqrt(energyA/(stop-start)),bRelativeDb:10*Math.log10(energyB/reference)};
      });
      const ramp=Math.round(.014*sr);
      let rampPeak=0;
      for(let i=0;i<3;i++)for(let j=0;j<ramp;j++){
        const pos=live.changes[i].frame+latency+j, k=pos-first, bass=a[2].left[k];
        const from=[buffers[0].getChannelData(0)[k],bass,0][i],to=[bass,0,.35*bass][i];
        const expected=(from+(to-from)*j/ramp)*live.scale[0];
        rampPeak=Math.max(rampPeak,Math.abs(left[pos]-expected));
      }
      return {sampleRate:sr,seconds,launch,makeup,legacyLaunch:dry.launch,latency,neutralPeak:nullPeak(dry,neutral),
        shiftedPeak:nullPeak(raised,layered),shiftB:layered.rows[3][5],identicalClockSamples:live.rows.length,
        stats:live.stats,changes:live.changes,windows,ramp,rampPeak};
    }""", [binary, source, rules])
    report['chromium'] = browser.version
print(json.dumps(report, indent=2))
assert not errors, errors
assert report['launch'] > 0 and report['latency'] >= 0
assert report['neutralPeak'] < 1e-6 and report['shiftedPeak'] < 1e-6
assert abs(report['shiftB']) == 2
assert report['identicalClockSamples'] == 31 and len(report['windows']) == 7
assert report['rampPeak'] < 2e-6
for w in report['windows']:
    assert w['peakErrorA'] < 2e-6 and w['peakErrorB'] < 2e-6, w
muted = report['windows'][1]
duck, release, solo = report['windows'][3:6]
assert muted['rmsA'] == 0
assert duck['bRelativeDb'] < -1 and solo['bRelativeDb'] < -1
assert abs(release['bRelativeDb']) < .01
path = root/'evidence/stems-audio.json'
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report, indent=2, allow_nan=False)+'\n')
