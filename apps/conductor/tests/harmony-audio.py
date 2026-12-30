"""Measure changes of tuning and pulse timing from the actual output PCM."""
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
# Dry, centred mix and isolated channels. Pinned beats for sustained triads
# (no pulse), automatic clock and authored keys for impulses (no tonality).
score = (root / 'Harmony.mleko').read_text()
score = re.sub(r'^\s*(?:(?:echo|duck|cue|phrase|pair|pace)\(.*\)|on .*\})$', '', score, flags=re.MULTILINE)
score = re.sub(r'mix: [\d.]+', 'mix: 0.5', score)
pulses = score.replace('    at(0beat', '''    key(dawn, at: 0beat, value: C_major)
    key(dusk, at: 0beat, value: D_major)
    key(dusk, at: 16beat, value: B_major)
    at(0beat''')
score = score.replace('tempo: auto, origin: auto', 'tempo: 120bpm, origin: 0ms')
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    page.add_script_tag(content='\n'.join(sources.values()))
    report = page.evaluate("""async ([binary,source,pulses])=>{
      const engine=await makeEngine(Uint8Array.from(atob(binary),c=>c.charCodeAt(0)),{events:[],kicks:[]});
      const sr=48000;
      const buffer=seconds=>new AudioBuffer({length:Math.ceil(sr*seconds),sampleRate:sr,numberOfChannels:2});
      const triad=n=>[0,4,7].map(k=>440*2**((k+n-9)/12));
      const cents=(a,b)=>1200*Math.log2(a/b);
      const scan=audio=>Promise.all(audio.map((b,d)=>engine.scanDeck(d,b)));
      function tones(d){
        const audio=buffer(16),x=audio.getChannelData(d);
        for(let part=0;part<2;part++){
          for(const f of triad(d?(part?-1:2):0)){
            for(let j=0;j<8*sr;j++)
              x[part*8*sr+j]+=.14*Math.min(1,j/480,(8*sr-j)/480)*Math.sin(2*Math.PI*f*j/sr);
          }
        }
        return audio;
      }
      async function render(score,buffers,scans,seconds){
        const plan=engine.compile(score);
        if(!plan.ok)throw Error(JSON.stringify(plan));
        if(!plan.lock.enabled||plan.harmony.mode!=='compatible'||plan.harmony.limit!==3)
          throw Error('Unexpected harmonic policy');
        const automatic=score!==pulses;
        if(automatic && plan.harmony.keys.length)throw Error('Unexpected key overrides in detection test');
        const grids=scans.map((s,d)=>s.gridFor(plan.decks[d],plan));
        if(!grids.every(g=>g.pinned===score.includes('120bpm')))throw Error('Unexpected tempo overrides');
        function evaluate(ta,tb,pa,pb,ra,rb){
          const a=scans[0].signals(grids[0],ta,pa,ra),b=scans[1].signals(grids[1],tb,pb,rb);
          const frame=engine.carbon.frame({a,b,mix:-1},plan);
          return {...frame,bpmA:a.bpm,bpmB:b.bpm};
        }
        const frames=Math.ceil(seconds*sr),ctx=new OfflineAudioContext(2,frames,sr);
        const clock={state:'running',destination:ctx.destination,get currentTime(){return ctx.currentTime;}};
        for(const k of ['createBufferSource','createBuffer','createDelay','createGain',
                        'createWaveShaper','createDynamicsCompressor'])clock[k]=ctx[k].bind(ctx);
        const t=createLockedTransport(clock,evaluate,()=>{},engine);
        buffers.forEach((b,d)=>t.load(d,b,grids[d]));
        await t.play();
        const pauses=[],transitions=[];
        for(let i=.25;i<(frames-256)/sr;i+=.25)pauses.push(ctx.suspend(i));
        const rendered=ctx.startRendering();
        for(const step of pauses){
          await step;
          t.pump();
          const row=t.rowAt();
          if(row.reason!=='locked')throw Error('Unexpected state '+row.reason);
          const {status,shiftA,shiftB,a,b}=row.harmony;
          const prev=transitions.at(-1);
          if(prev?.status!==status || prev.shiftA!==shiftA || prev.shiftB!==shiftB)
            transitions.push({time:ctx.currentTime,status,shiftA,shiftB,keyA:a.key,keyB:b.key});
          await ctx.resume();
        }
        const out=await rendered,stats=t.stats;
        t.pause();
        if(stats.misses)throw Error('Missed deadline');
        const channels=[out.getChannelData(0),out.getChannelData(1)];
        if(channels.some(x=>!x.every(Number.isFinite)))throw Error('Non-finite output');
        return {channels,report:{transitions,stats}};
      }
      // Independent spectrum measurement. One-second Hann window, averaged
      // down to 3 kHz. Interpolate local maxima on a quarter-Hz DFT grid.
      function peaks(x,time){
        const n=3000,start=(time-.5)*sr,step=sr/n,samples=new Float64Array(n);
        for(let j=0;j<n;j++){
          for(let i=0;i<step;i++)samples[j]+=x[start+j*step+i];
          samples[j]*=1-Math.cos(2*Math.PI*j/n);
        }
        const bins=[];
        for(let hz=210;hz<=460;hz+=.25){
          const dc=Math.cos(2*Math.PI*hz/n),ds=Math.sin(2*Math.PI*hz/n);
          let r=0,i=0,c=1,s=0;
          for(let j=0;j<n;j++){
            r+=samples[j]*c;i+=samples[j]*s;
            const next=c*dc-s*ds;s=s*dc+c*ds;c=next;
          }
          bins.push(Math.log(Math.hypot(r,i)+1e-15));
        }
        const maxima=[];
        for(let k=1;k<bins.length-1;k++){
          const l=bins[k-1],m=bins[k],r=bins[k+1];
          if(m>l&&m>=r)maxima.push({f:210+.25*(k+.5*(l-r)/(l-2*m+r)),m});
        }
        const result=[];
        for(const {f} of maxima.sort((a,b)=>b.m-a.m)){
          if(result.every(p=>Math.abs(p-f)>20))result.push(f);
          if(result.length===3)break;
        }
        if(result.length!==3)throw Error('Missing spectral peak at '+time);
        return result.sort((a,b)=>a-b);
      }
      const audio=[tones(0),tones(1)],scans=await scan(audio);
      const automatic={detected:scans.map(s=>s.keys),pinnedBpm:120,
        inputs:[['C_major'],['D_major','B_major']],changeAtSeconds:8,windowSeconds:1,
        meter:'Hann DFT, strongest three separated peaks, 210–460 Hz'};
      let baseline;
      for(const [name,text] of Object.entries({
        control:source.replace('change: 4beat, enabled: true','change: 4beat, enabled: false'),
        forward:source,
        reverse:source.replace('master: dawn','master: dusk').replace('lock(dusk, to: dawn','lock(dawn, to: dusk')
      })){
        const {channels,report}=await render(text,audio,scans,15.5);
        if(name==='control')baseline=channels;
        else{
          const leader=name==='forward'?0:1;
          const x=channels[leader],control=baseline[leader];
          let diff=0;
          for(let i=0;i<x.length;i++)diff=Math.max(diff,Math.abs(x[i]-control[i]));
          report.maxLeaderSampleDelta=diff;
        }
        report.windows=[2,4,6,10,12,14].map(time=>{
          const [hzA,hzB]=channels.map(x=>peaks(x,time)),offset=time<8?2:-1;
          const expectedA=triad(name==='reverse'?offset:0),expectedB=triad(name==='forward'?0:offset);
          return {time,hzA,hzB,gapCents:hzB.map((f,i)=>cents(f,hzA[i])),
            errorA:hzA.map((f,i)=>cents(f,expectedA[i])),errorB:hzB.map((f,i)=>cents(f,expectedB[i]))};
        });
        automatic[name]=report;
      }
      const count=38;
      function drift(d){
        const times=[.2];
        for(let i=1;i<count;i++)times.push(times.at(-1)+60/(d?135-i*.28:110+i*.38));
        const audio=buffer(times.at(-1)+.6),x=audio.getChannelData(d);
        for(const t of times)for(let j=0;j<300;j++)x[Math.round(t*sr)+j]=.7*Math.exp(-j/32);
        return {audio,times};
      }
      function detect(x){
        const peaks=[];
        let last=-sr;
        for(let j=0;j<x.length;j++){
          const amplitude=Math.abs(x[j]);
          if(amplitude<.01)continue;
          if(j-last>.002*sr)peaks.push({sample:j,amplitude});
          else if(amplitude>peaks.at(-1).amplitude)peaks[peaks.length-1]={sample:j,amplitude};
          last=j;
        }
        return peaks.map(p=>p.sample);
      }
      const inputs=[drift(0),drift(1)],clicks=inputs.map(p=>p.audio);
      const {channels,report:pulse}=await render(pulses,clicks,await scan(clicks),inputs[0].times.at(-1)+.3);
      const [a,b]=channels.map(detect);
      const maxAbs=v=>Math.max(...v.map(Math.abs));
      pulse.counts=[a.length,b.length];
      pulse.authoredKeys=['C_major','D_major to B_major at beat 16'];
      pulse.inputTimesSeconds=inputs.map(p=>p.times);
      pulse.samples=[a,b];
      pulse.gapsMs=a.map((s,i)=>1000*(b[i]-s)/sr);
      pulse.maxBeatGapMs=maxAbs(pulse.gapsMs);
      pulse.maxLeaderDeviationMs=maxAbs(a.map((s,i)=>1000*((s-a[0])/sr-inputs[0].times[i]+.2)));
      const matched=[...automatic.forward.windows,...automatic.reverse.windows];
      const summary={
        maxLeaderSampleDelta:Math.max(automatic.forward.maxLeaderSampleDelta,automatic.reverse.maxLeaderSampleDelta),
        maxNoteErrorCents:maxAbs(matched.flatMap(w=>[...w.errorA,...w.errorB])),
        maxGapCents:maxAbs(matched.flatMap(w=>w.gapCents)),
        maxLeaderErrorCents:maxAbs([...automatic.forward.windows.flatMap(w=>w.errorA),
          ...automatic.reverse.windows.flatMap(w=>w.errorB)]),
        controlGapsCents:automatic.control.windows.map(w=>w.gapCents[0]),
      };
      // Combine the two probes. Both tempo maps and both tonal maps must
      // now come from PCM. Use the same independently metered sustained
      // frequencies and impulsive timing references as the isolated tests.
      const composite=audio.map((b,d)=>{
        const x=b.getChannelData(d),click=clicks[d].getChannelData(d);
        for(let j=0;j<x.length;j++)x[j]=x[j]*.22+(click[j]||0);
        return b;
      });
      const measured=await scan(composite);
      const free=source.replaceAll('tempo: 120bpm, origin: 0ms','tempo: auto, origin: auto');
      const joint=await render(free,composite,measured,14.75);
      const combined=joint.report;
      combined.detected=measured.map(s=>s.keys);
      combined.windows=[2,4,6,11,12,14].map(time=>{
        const [hzA,hzB]=joint.channels.map(x=>peaks(x,time));
        return {time,hzA,hzB,gapCents:hzB.map((f,i)=>cents(f,hzA[i]))};
      });
      // High-pass the output before metering the impulses. Adjacent
      // lobes of one interpolated pulse should count as one event.
      combined.samples=joint.channels.map(x=>{
        const spikes=[];
        for(let j=1;j<x.length;j++){
          const amp=Math.abs(x[j]-x[j-1]);
          if(amp<.032)continue;
          const prev=spikes.at(-1);
          if(!prev||j-prev.j>.01*sr)spikes.push({j,amp});
          else if(amp>prev.amp){prev.amp=amp;prev.j=j;}
        }
        return spikes.map(v=>v.j);
      });
      combined.maxGapCents=maxAbs(combined.windows.flatMap(w=>w.gapCents));
      combined.gapsMs=combined.samples[0].map((s,i)=>1000*(combined.samples[1][i]-s)/sr);
      combined.maxBeatGapMs=maxAbs(combined.gapsMs);
      return {sampleRate:sr,automatic,pulse,summary,combined};
    }""", [binary, score, pulses])
    report['chromium'] = browser.version
assert not errors, errors
automatic, summary, pulse = report['automatic'], report['summary'], report['pulse']
assert [[r['key'] for r in rows] for rows in automatic['detected']] == [[0], [2, 11]]
assert abs(automatic['detected'][1][1]['time'] - 8) < .5
assert all(r['confidence'] >= .55 for rows in automatic['detected'] for r in rows)


def shifts(run):
    return [(row['shiftA'], row['shiftB']) for row in run['transitions']]


assert shifts(automatic['control']) == [(0, 0)]
assert shifts(automatic['forward']) == shifts(pulse) == [(0, -2), (0, 1)]
assert shifts(automatic['reverse']) == [(2, 0), (-1, 0)]
for window in automatic['control']['windows']:
    assert all(abs(error) < .1 for error in window['errorA'] + window['errorB'])
assert summary['maxNoteErrorCents'] < 5 and summary['maxGapCents'] < 5
assert summary['maxLeaderErrorCents'] < .1
assert summary['maxLeaderSampleDelta'] == 0
assert pulse['counts'] == [38, 38]
assert pulse['maxBeatGapMs'] < 2 and pulse['maxLeaderDeviationMs'] < .1
print(summary)
print('Paired pulses', pulse['counts'], 'Maximum gap (ms)', pulse['maxBeatGapMs'])
joint = report['combined']
assert [[r['key'] for r in rows] for rows in joint['detected']] == [[0], [2, 11]]
assert abs(joint['detected'][1][1]['time'] - 8) < .5
assert shifts(joint) == [(0, -2), (0, 1)]
assert [len(x) for x in joint['samples']] == [28, 28]
assert joint['maxBeatGapMs'] < 2 and joint['maxGapCents'] < 10
print('Automatic tempo and key, max cents and ms', joint['maxGapCents'], joint['maxBeatGapMs'])
path = root / 'evidence/harmony-audio.json'
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
