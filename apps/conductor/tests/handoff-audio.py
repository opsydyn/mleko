"""Exercise Handoff on dry split-channel diagnostic signals in offline Chromium."""
import base64
import sys
variant = 'Timbre' if '--timbre' in sys.argv else 'Handoff'
import json
import math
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
# Preserve the demo transition and locks. Isolate the gain path, fix the
# neutral score fader, and supply known timing and key references. The two
# decks play into different stereo channels for independent PCM measurement.
source = (root / (variant+'.mleko')).read_text()
source = re.sub(r'^\s*(?:(?:echo|duck|cue|pair|pace|key)\(.*\)|on (?:dawn|dusk)\..*\})$',
                '', source, flags=re.MULTILINE)
source = re.sub(r'mix: [\d.]+', 'mix: 0.5', source)
source = re.sub(r'duration: \d+beat', 'duration: 8beat', source)
source = source.replace('tempo: auto, origin: auto', 'tempo: 120bpm, origin: 0ms')
source = source.replace('    transition(dawn, to: dusk)', '''    cue(dawn.drop, at: 16beat)
    cue(dusk.drop, at: 20beat)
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
    page.add_script_tag(content='\n'.join(sources.values()))
    report = page.evaluate("""async ([binary,source])=>{
      const engine=await makeEngine(Uint8Array.from(atob(binary),c=>c.charCodeAt(0)),{events:[],kicks:[]});
      const sr=48000, duration=4, cue=[16,20];
      const cents=(f,g)=>1200*Math.log2(f/g);
      const maxAbs=v=>Math.max(...v.map(Math.abs));
      const db=ratio=>20*Math.log10(Math.max(1e-9,ratio));
      const frequency=[440*2**(-9/12),440*2**(-7/12)];
      async function fixture(kind,tempoB=120){
        const audio=cue.map((landing,d)=>{
          const b=new AudioBuffer({length:16*sr,sampleRate:sr,numberOfChannels:2});
          const x=b.getChannelData(d);
          if(kind==='click'){
            // The doubled crest marks each deck's drop.
            const step=sr*60/(d?tempoB:120);
            for(let k=1;k<32;k++)for(let j=0;j<300;j++)
              x[Math.round(k*step)+j]=(k===landing ? .6 : .3)*Math.exp(-j/32);
          }else{
            const hz=kind==='low'?48:frequency[d];
            for(let j=0;j<x.length;j++)x[j]=.23*Math.sin(2*Math.PI*hz*j/sr);
          }
          return b;
        });
        return {audio,tempoB,scans:await Promise.all(audio.map((b,d)=>engine.scanDeck(d,b)))};
      }
      async function render(text,{audio,scans,tempoB}){
        const plan=engine.compile(text);
        if(!plan.ok)throw Error(JSON.stringify(plan));
        const {from,to,resolve}=plan.transition;
        if(plan.transition.duration!==8 || !plan.transition.enabled || plan.harmony.keys.length!==2 ||
           !plan.lock.enabled || !plan.phrase.enabled || plan.phrase.cues.length!==2 || !plan.harmony.enabled ||
           plan.decks[0].tempo!==120 || plan.decks[1].tempo!==tempoB || plan.routes.length || plan.pace.length)
          throw Error('Unexpected diagnostic score '+JSON.stringify(plan));
        const grids=scans.map((s,d)=>s.gridFor(plan.decks[d],plan));
        const evaluate=(ta,tb,pa,pb,ra,rb,row)=>{
          const a=scans[0].signals(grids[0],ta,pa,ra),b=scans[1].signals(grids[1],tb,pb,rb);
          return {...engine.carbon.frame({a,b,mix:-1,handoff:row?.handoff},plan),bpmA:a.bpm,bpmB:b.bpm};
        };
        const landingSeconds=cue[from]/2,frames=(landingSeconds+2)*sr;
        const ctx=new OfflineAudioContext(2,frames,sr);
        // Keep all production node constructors, advancing only on the
        // offline clock. Suspend in small batches so the queue never starves.
        const clock=new Proxy(ctx,{get(context,key){
          if(key==='state')return 'running';
          const value=context[key];
          return typeof value==='function'?value.bind(context):value;
        }});
        const t=createLockedTransport(clock,evaluate,()=>{},engine);
        audio.forEach((b,d)=>t.load(d,b,grids[d]));
        await t.play();
        const pauses=[],leadChanges=[];
        for(let i=.125;i<frames/sr;i+=.125)pauses.push(ctx.suspend(i));
        const rendered=ctx.startRendering();
        for(const step of pauses){
          await step;
          t.pump();
          const row=t.rowAt(),h=row.handoff;
          if(!h)throw Error('Missing handoff at '+ctx.currentTime+' '+row.reason);
          if(h.phase!==leadChanges.at(-1)?.phase || h.leader!==leadChanges.at(-1)?.leader)
            leadChanges.push({time:ctx.currentTime,phase:h.phase,leader:h.leader});
          await ctx.resume();
        }
        const out=await rendered,stats=t.stats;
        t.pause();
        if(stats.misses)throw Error('Missed deadline');
        const channels=[out.getChannelData(0),out.getChannelData(1)];
        if(channels.some(x=>!x.every(Number.isFinite)))throw Error('Non-finite output');
        return {channels,run:{from,to,resolve,landingSeconds,leadChanges,stats}};
      }
      const blend=source.replace('bass: exchange','bass: blend');
      const low=source.replace('D_major','C_major');
      const dry=low.replace('bass: exchange','bass: blend');
      // Measure audible introduction and crest separation in rendered PCM.
      // The muted deck is inaudible before its entrance and after its exit.
      const click=await render(blend,await fixture('click'));
      function impulses(x){
        const peaks=[];
        for(let i=0;i<x.length;i++){
          const level=Math.abs(x[i]);
          if(level<.002)continue;
          const prev=peaks.at(-1);
          if(!prev || i-prev.i>.01*sr)peaks.push({i,level});
          else if(level>prev.level){prev.i=i;prev.level=level;}
        }
        return peaks;
      }
      const [l,r]=click.channels.map(impulses);
      const latency=l[0].i/sr-.5;
      const pairs=[];
      for(let beat=9;beat<=15;beat++){
        const [a,b]=[l,r].map(peaks=>peaks.filter(p=>Math.abs(p.i/sr-latency-beat/2)<.1));
        if(a.length!==1||b.length!==1)throw Error('Missing or doubled pulse pair at beat '+beat+' '+JSON.stringify({l,r}));
        pairs.push({beat,sampleA:a[0].i,sampleB:b[0].i,gapMs:1000*(a[0].i-b[0].i)/sr});
      }
      const strongest=r.reduce((a,b)=>a.level>b.level?a:b);
      const pulses={pairs,maxGapMs:maxAbs(pairs.map(p=>p.gapMs)),latencyMs:1000*latency,
        landingErrorMs:1000*(strongest.i/sr-latency-8),counts:[l.length,r.length],peakB:strongest.i};
      // Verify leadership independently from pulse spacing. Use a different
      // source tempo on deck B. Compare overlapping beats relative to the
      // incoming accent, without assuming a particular tempo glide.
      const different=blend.replace(/(source dusk .*?tempo: )120bpm/,(_,prefix)=>prefix+'128bpm');
      const ramp=await render(different,await fixture('click',128));
      const [early,late]=ramp.channels.map(impulses);
      const landing=late.reduce((a,b)=>a.level>b.level?a:b),index=late.indexOf(landing);
      if(index<7 || late.length-index<4)throw Error('Missed transfer accent '+JSON.stringify({early,late}));
      const bpm=(a,b)=>60*sr*2/(b.i-a.i);
      const overlap=late.slice(index-7,index).map((b,i)=>{
        const a=early[8+i];
        return {sampleA:a.i,sampleB:b.i,gapMs:1000*(a.i-b.i)/sr};
      });
      const transfer={sourceBpm:120,targetBpm:128,firstBpm:bpm(early[0],early[2]),lastBpm:bpm(late[index+1],late[index+3]),
        pairs:overlap,maxGapMs:maxAbs(overlap.map(p=>p.gapMs)),landingSample:landing.i};
      // Independent RMS and positive-going zero crossing meters.
      function rms(x,time,width){
        const n=Math.round(width*sr),start=Math.round(time*sr-n/2);
        let power=0;
        for(let i=start;i<start+n;i++)power+=x[i]*x[i];
        return Math.sqrt(power/n);
      }
      function hz(x,time){
        const edges=[],center=Math.round(time*sr);
        for(let i=center-.1*sr;i<center+.1*sr;i++)
          if(x[i-1]<=0 && x[i]>0)edges.push(i-x[i]/(x[i]-x[i-1]));
        return edges.length>3?sr*(edges.length-1)/(edges.at(-1)-edges[0]):null;
      }
      const tones=await fixture('tone'),runs={};
      for(const [name,text] of Object.entries({
        forward:blend, reverse:blend.replace('master: dawn','master: dusk')
          .replace('lock(dusk, to: dawn','lock(dawn, to: dusk').replace('transition(dawn, to: dusk','transition(dusk, to: dawn'),
        matched:blend.replace('resolve: native_key','resolve: matched_key')
      })){
        const {run,channels}=await render(text,tones);
        const {from,to,landingSeconds,resolve}=run;
        const start=landingSeconds-duration,scale=rms(channels[from],1+latency,.5);
        const windows=[];
        for(const progress of [-.25,0,.125,.25,.375,.5,.625,.75,.875,1,1.25]){
          const time=start+duration*progress;
          const [levelA,levelB]=channels.map(x=>rms(x,time+latency,.2)/scale);
          const [hzA,hzB]=channels.map((x,d)=>[levelA,levelB][d]>.02?hz(x,time+latency):null);
          windows.push({progress,time,levelA,levelB,hzA,hzB,gapCents:hzA&&hzB?cents(hzB,hzA):null});
        }
        const after=windows.at(-1),target=frequency[resolve==='native_key'?to:from];
        run.landingErrorCents=cents(to?after.hzB:after.hzA,target);
        run.maxGapCents=maxAbs(windows.map(w=>w.gapCents).filter(g=>g!==null));
        run.windows=windows;
        run.minJointDb=0;
        let crossing;
        for(let i=0;i<=500;i++){
          const time=start-.5+i/100;
          const levels=channels.map(x=>rms(x,time+latency,.02)/scale);
          run.minJointDb=Math.min(run.minJointDb,db(Math.hypot(...levels)));
          if(crossing===undefined && levels[to]>=levels[from])crossing=time;
        }
        run.crossoverMs=1000*(crossing-start-duration/2);
        runs[name]=run;
      }
      const sub=await fixture('low');
      const reference=await render(dry,sub),exchanged=await render(low,sub);
      const attenuation=(i,t)=>db(rms(exchanged.channels[i],latency+t,.25)/rms(reference.channels[i],latency+t,.25));
      const bass={hz:48,incomingDb:attenuation(1,5),outgoingDb:attenuation(0,7),
        earlyLeadDb:attenuation(0,5),lateLeadDb:attenuation(1,7)};
      const results=Object.values(runs);
      const summary={maxGapCents:maxAbs(results.map(r=>r.maxGapCents)),
        maxLandingCents:maxAbs(results.map(r=>r.landingErrorCents)),
        maxCrossoverMs:maxAbs(results.map(r=>r.crossoverMs)),
        minJointDb:Math.min(...results.map(r=>r.minJointDb)),maxPulseGapMs:pulses.maxGapMs};
      return {sampleRate:sr,bpm:120,inputHz:frequency,dropBeats:cue,durationSeconds:duration,pulses,runs,bass,transfer,summary};
    }""", [binary, source])
    report['chromium'] = browser.version
assert not errors, errors
for name, run in report['runs'].items():
    leader = int(name == 'reverse')
    lead = run['leadChanges']
    assert run['from'] == leader and run['to'] == 1 - leader, run
    assert run['resolve'] == ('matched_key' if name == 'matched' else 'native_key')
    assert [(s['phase'], s['leader']) for s in lead] == [
        ('waiting', leader), ('mixing', leader), ('landed', 1 - leader)
    ], lead
    landing = run['landingSeconds']
    # These are clock observations every 125 ms. The sample-domain timing
    # check is separate and uses the pulse crest from the actual render.
    assert abs(lead[1]['time'] - (landing - 4)) <= .18, lead
    assert abs(lead[2]['time'] - landing) <= .18, lead
    windows = run['windows']
    old, new = ('levelB', 'levelA') if leader else ('levelA', 'levelB')
    assert windows[0][old] > .98 and windows[0][new] < 1e-4, windows[0]
    assert windows[-1][old] < 1e-4 and windows[-1][new] > .98, windows[-1]
    shared = [w for w in windows if 0 < w['progress'] < 1]
    assert all(w['gapCents'] is not None for w in shared), shared
    assert all(v[old] > w[old] and v[new] < w[new] for v, w in zip(shared, shared[1:])), shared
    # Verify the glide trajectory too. Identical but wrongly tuned decks
    # could otherwise satisfy pitch-gap and endpoint checks.
    for row in shared:
        p = row['progress']
        curve = p*p*(3-2*p)
        if name == 'reverse':
            curve = 1-curve
        if name == 'matched':
            curve = 0
        expected = report['inputHz'][0] * 2**(curve/6)
        assert all(abs(1200*math.log2(row[k]/expected)) < 5 for k in ('hzA', 'hzB')), row
    assert run['minJointDb'] > -1.5, run
    assert abs(run['crossoverMs']) <= 40, run
    assert abs(run['landingErrorCents']) < 3 and run['maxGapCents'] < 10, run
bass = report['bass']
assert max(bass['incomingDb'], bass['outgoingDb']) < -6, bass
assert min(bass['earlyLeadDb'], bass['lateLeadDb']) > -3, bass
pulses = report['pulses']
assert len(pulses['pairs']) == 7 and pulses['maxGapMs'] < 2, pulses
assert abs(pulses['landingErrorMs']) < 2, pulses
transfer = report['transfer']
assert abs(transfer['firstBpm'] - 120) < .1 and abs(transfer['lastBpm'] - 128) < .1, transfer
assert transfer['maxGapMs'] < 2, transfer
samples = [p['sampleB'] for p in transfer['pairs']] + [transfer['landingSample']]
spacings = [b-a for a,b in zip(samples, samples[1:])]
assert all(x > y for x,y in zip(spacings, spacings[1:])), spacings
assert pulses['counts'] == [15, 11], pulses
path = root / ('evidence/'+variant.lower()+'-audio.json')
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report, indent=2, allow_nan=False) + '\n')
print(variant,'rendered PCM', report['summary'], bass)
