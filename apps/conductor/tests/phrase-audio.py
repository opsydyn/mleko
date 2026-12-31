"""Measure section matching at the output of Carbon's real Web Audio transport.

The two channels carry diagnostic impulses at different tempos. Three distinct
levels encode three authored sections. A second test uses unlabelled, pulsed
noise to exercise automatic analysis. Both output detectors see only audio.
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
# Preserve the player's example lock and pace. Dry, centred playback isolates
# each input on a separate channel. The score defines the source cue positions.
score = (root / 'Phrase.mleko').read_text()
score = re.sub(r'^\s*(?:(?:echo|duck|cue)\(.*\)|on .*\})$', '', score, flags=re.MULTILINE)
score = re.sub(r'mix: [\d.]+', 'mix: 0.5', score)
automatic_score = score
# Reuse the clock regression's signal generator verbatim.
fixture = (root / 'tests/phrase-detection.test.mjs').read_text()
fixture = fixture[fixture.index('const shapes='):fixture.index('\ntest(')]
score = score.replace('    at(0beat', '''    cue(dawn.buildup, at: 12beat)
    cue(dawn.drop, at: 28beat)
    cue(dawn.breakdown, at: 44beat)
    cue(dusk.buildup, at: 16beat)
    cue(dusk.drop, at: 26beat)
    cue(dusk.breakdown, at: 46beat)

    at(0beat''')
errors = []
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: errors.append(r.url[:80]))
    page.add_script_tag(content='\n'.join(sources.values()))
    page.add_script_tag(content=fixture)
    report = page.evaluate("""async ([binary,source,automaticScore])=>{
      const engine=await makeEngine(Uint8Array.from(atob(binary),c=>c.charCodeAt(0)),{events:[],kicks:[]});
      const sr=48000,count=70,measured=53,bpm=[116,128],origin=.2;
      const frequencies=[440,997],windowSeconds=.4,kinds=['buildup','drop','breakdown'];
      const cues=[[12,28,44],[16,26,46]],levels=[.42,.9,.66];
      const sourceTime=(d,i)=>origin+60*i/bpm[d];
      function buffer(d,tones){
        const length=Math.ceil(sr*sourceTime(d,count));
        const audio=new AudioBuffer({length,sampleRate:sr,numberOfChannels:2});
        const x=audio.getChannelData(d);
        if(tones){
          for(let j=0;j<length;j++)x[j]=.4*Math.sin(2*Math.PI*frequencies[d]*j/sr);
        }else{
          for(let i=0;i<count;i++){
            const peak=levels[cues[d].indexOf(i)]??.14;
            const start=Math.round(sourceTime(d,i)*sr);
            for(let j=0;j<300;j++)x[start+j]=peak*Math.exp(-j/32);
          }
        }
        return audio;
      }
      const clicks=[buffer(0,false),buffer(1,false)];
      const scans=await Promise.all(clicks.map((b,d)=>engine.scanDeck(d,b)));
      const impulses={scans,buffers:clicks,bpm,origin,measured};
      async function render(plan,tones,material=impulses){
        const {scans,buffers,bpm,origin,measured}=material;
        const grids=scans.map((s,d)=>s.gridFor(plan.decks[d],plan));
        if(!grids.every((g,d)=>g.reliable && !g.pinned && Math.abs(g.tempoAt(origin)-bpm[d])<.5))
          throw Error('Unexpected detected beat grid '+JSON.stringify(grids));
        function evaluate(ta,tb,pa,pb,ra,rb){
          const a=scans[0].signals(grids[0],ta,pa,ra),b=scans[1].signals(grids[1],tb,pb,rb);
          const frame=engine.carbon.frame({a,b,mix:-1},plan);
          return {...frame,bpmA:a.bpm,bpmB:b.bpm};
        }
        // Integrate just past the final wanted attack using only leader
        // source BPM and score pace.
        let seconds=origin;
        for(let i=0;i<(measured-1)*100;i++)
          seconds+=.6/bpm[plan.master]/engine.carbon.pace((i+.5)/100,plan);
        const frames=Math.ceil(sr*(seconds+.25));
        const ctx=new OfflineAudioContext(2,frames,sr);
        const clock={state:'running',destination:ctx.destination,get currentTime(){return ctx.currentTime;}};
        for(const k of ['createBufferSource','createBuffer','createDelay','createGain',
                        'createWaveShaper','createDynamicsCompressor'])clock[k]=ctx[k].bind(ctx);
        const t=createLockedTransport(clock,evaluate,()=>{},engine);
        buffers.forEach((b,d)=>t.load(d,tones?buffer(d,true):b,grids[d]));
        await t.play();
        const route=t.rowAt().phrase?.route,shifts=new Set();
        let checks=0,maxBeatPhaseError=0;
        // OfflineAudioContext does not wait for real-time timers.
        const pauses=[];
        for(let i=.25;i<(frames-256)/sr;i+=.25)pauses.push(ctx.suspend(i));
        const rendered=ctx.startRendering();
        for(const step of pauses){
          await step;
          t.pump();
          const row=t.rowAt();
          if(row.reason!=='locked')throw Error('Unexpected state '+row.reason);
          const phase=grids[1].beatAt(row.timeB)-grids[0].beatAt(row.timeA);
          maxBeatPhaseError=Math.max(maxBeatPhaseError,Math.abs(phase-Math.round(phase)));
          shifts.add(Math.round(row.shift));checks++;
          await ctx.resume();
        }
        const out=await rendered;
        const stats=t.stats;
        t.pause();
        if(stats.misses || maxBeatPhaseError>1e-7)throw Error('Lost beat phase or missed a deadline');
        return {channels:[out.getChannelData(0),out.getChannelData(1)],grids,frames,report:{
          checks,stats,maxBeatPhaseError,shifts:[...shifts],pairs:route?.pairs??[],edits:route?.edits??[],
          bpm:grids.map(g=>g.tempoAt(origin)),duration:frames/sr}};
      }
      // No access to the expected times or beat grid. Recover click peaks
      // and amplitude-coded section identities from each output channel.
      function detect(x){
        const peaks=[];
        let last=-sr;
        for(let j=0;j<x.length;j++){
          if(!Number.isFinite(x[j]))throw Error('Non-finite output');
          const amplitude=Math.abs(x[j]);
          if(amplitude<.01)continue;
          if(j-last>.002*sr)peaks.push({sample:j,amplitude});
          else if(amplitude>peaks.at(-1).amplitude)peaks[peaks.length-1]={sample:j,amplitude};
          last=j;
        }
        // The median is an ordinary .14 click. Relative peak ratios
        // remove Web Audio compressor make-up gain from classification.
        const base=peaks.map(p=>p.amplitude).sort((a,b)=>a-b)[Math.floor(peaks.length/2)];
        const accents=peaks.flatMap(({sample,amplitude},index)=>{
          const relative=.14*amplitude/base;
          if(relative<.28)return [];
          const kind=relative<.54?'buildup':relative<.78?'breakdown':'drop';
          return [{kind,index,sample,amplitude}];
        });
        if(accents.map(a=>a.kind).join()!==kinds.join())
          throw Error('Missing or repeated accent '+JSON.stringify(accents));
        if(peaks.length!==measured)
          throw Error('Expected '+measured+' beats, got '+peaks.length+' at '+peaks.map(p=>(p.sample/sr).toFixed(4)));
        return {peaks,accents};
      }
      async function impulsePass(plan){
        const {channels,report}=await render(plan,false);
        const [a,b]=channels.map(detect);
        // Verify every leader impulse relative to its first rendered
        // attack. The implicit device/graph latency cancels in the delta.
        const leader=(plan.master?b:a).peaks;
        let reference=0,maxLeaderDeviationMs=0;
        for(let i=1;i<measured;i++){
          for(let j=0;j<100;j++)
            reference+=.6/bpm[plan.master]/engine.carbon.pace(i-1+(j+.5)/100,plan);
          const elapsed=(leader[i].sample-leader[0].sample)/sr;
          maxLeaderDeviationMs=Math.max(maxLeaderDeviationMs,1000*Math.abs(elapsed-reference));
        }
        const pairs=kinds.map((kind,i)=>{
          const l=a.accents[i],r=b.accents[i];
          return {kind,beatA:cues[0][i],beatB:cues[1][i],indexA:l.index,indexB:r.index,
            outputA:l.sample/sr,outputB:r.sample/sr,deltaMs:1000*(r.sample-l.sample)/sr};
        });
        const gaps=a.peaks.map((p,i)=>1000*(b.peaks[i].sample-p.sample)/sr);
        const maxBeatGapMs=Math.max(...gaps.map(Math.abs));
        return {...report,leader:plan.master,enabled:plan.phrase.enabled,beatCount:gaps.length,maxLeaderDeviationMs,
          accents:pairs,maxBeatGapMs,maxCueGapMs:Math.max(...pairs.map(p=>Math.abs(p.deltaMs)))};
      }
      function frequency(x,start,size){
        let first,last,n=0;
        for(let j=start;j<start+size;j++){
          if(!Number.isFinite(x[j]))throw Error('Invalid tone');
          if(x[j]<=0 && x[j+1]>0){
            const at=j-x[j]/(x[j+1]-x[j]);
            first??=at;last=at;n++;
          }
        }
        if(n<10)throw Error('Unexpected tone dropout');
        return (n-1)*sr/(last-first);
      }
      async function tones(plan){
        const {channels,frames,report}=await render(plan,true);
        const windows=[],size=windowSeconds*sr;
        for(let i=.1*sr;i+size<frames;i+=size){
          const [hzA,hzB]=channels.map(x=>frequency(x,i,size));
          windows.push({time:(i+size/2)/sr,hzA,hzB,
            centsA:1200*Math.log2(hzA/frequencies[0]),centsB:1200*Math.log2(hzB/frequencies[1])});
        }
        return {...report,windows,maxAbsCentsA:Math.max(...windows.map(w=>Math.abs(w.centsA))),
          maxAbsCentsB:Math.max(...windows.map(w=>Math.abs(w.centsB)))};
      }
      // Scan mono PCM with no metadata or authored markers. Route that
      // identical material to one output channel per deck for measurement.
      async function autoTest(){
        const signals=shapes.map(noise);
        const material={
          scans:await Promise.all(signals.map((b,d)=>engine.scanDeck(d,b))),
          buffers:signals.map((b,d)=>{
            const audio=new AudioBuffer({length:b.length,sampleRate:sr,numberOfChannels:2});
            audio.copyToChannel(b.getChannelData(0),d);
            return audio;
          }),
          origin:0,measured:59,bpm:shapes.map(s=>s.bpm)
        };
        // A 20 ms moving RMS, evaluated every millisecond, identifies
        // the onset and end of the loud passage. Its bounding thresholds
        // refer to this calibration signal only, in linear output units.
        // The slow buildup is tested on the section grid, not assigned a
        // spurious sample-accurate start time by the energy detector.
        const size=.02*sr,step=.001*sr,high=.05,low=.009;
        function edges(x){
          let sum=0,drop,breakdown;
          for(let i=0;i<x.length;i++){
            if(!Number.isFinite(x[i]))throw Error('Non-finite noise sample');
            sum+=x[i]*x[i];
            if(i>=size)sum-=x[i-size]*x[i-size];
            if(i<size||i%step)continue;
            const rms=Math.sqrt(Math.max(0,sum)/size);
            const time=(i-size/2)/sr;
            if(rms>high)drop??=time;
            if(rms>low)breakdown=time;
          }
          if(!(breakdown>drop))throw Error('Did not detect a loud passage');
          return {drop,breakdown};
        }
        const pass=async text=>{
          const plan=engine.compile(text);
          if(!plan.ok||!plan.lock?.enabled||!plan.pace.length||plan.routes.length||plan.phrase?.cues.length!==0)
            throw Error(plan.message||'Expected unlabelled automatic phrase score');
          const {grids,channels,report}=await render(plan,false,material);
          const detected=grids.map(g=>g.markers.map(({kind,beat,time,confidence,manual})=>
            ({kind,beat,time,confidence,manual})));
          const [a,b]=channels.map(edges);
          const marks=['drop','breakdown'].map(kind=>({kind,outputA:a[kind],outputB:b[kind],
            deltaMs:Math.round((b[kind]-a[kind])*1000)}));
          return {...report,enabled:plan.phrase.enabled,detected,edges:marks};
        };
        const control=await pass(automaticScore.replace(/(phrase[(].*enabled: )true/,'$1false'));
        const forward=await pass(automaticScore);
        return {shapes,score:automaticScore,control,forward,
          meter:{windowMs:size*1000/sr,stepMs:step*1000/sr,firstRmsAbove:high,lastRmsAbove:low}};
      }
      function compile(text){
        const plan=engine.compile(text);
        if(!plan.ok||!plan.lock?.enabled||!plan.pace.length||plan.routes.length||plan.phrase?.cues.length!==6)
          throw Error(plan.message||'Expected dry phrase score with six markers and tempo automation');
        return plan;
      }
      const control=await impulsePass(compile(source.replace(/(phrase[(].*enabled: )true/,'$1false')));
      const plan=compile(source);
      const forward=await impulsePass(plan);
      const pitch=await tones(plan);
      const reverse=await impulsePass(compile(source.replace('master: dawn','master: dusk')
        .replace('lock(dusk, to: dawn','lock(dawn, to: dusk')));
      const summary={maxCueGapMs:Math.max(forward.maxCueGapMs,reverse.maxCueGapMs),
        maxBeatGapMs:Math.max(forward.maxBeatGapMs,reverse.maxBeatGapMs),
        controlCueGapMs:control.maxCueGapMs,pitchWindows:pitch.windows.length,
        maxAbsCentsA:pitch.maxAbsCentsA,maxAbsCentsB:pitch.maxAbsCentsB};
      const automatic=await autoTest();
      return {sampleRate:sr,bpm,frequencies,windowSeconds,summary,control,forward,reverse,pitch,automatic,score:source};
    }""", [binary, score, automatic_score])
    report['chromium'] = browser.version

assert not errors, errors
summary = report['summary']
print(json.dumps(summary, indent=2))
control = report['control']
assert not control['enabled'] and not control['pairs'] and not control['edits']
assert all(p['indexA'] == p['beatA'] and p['indexB'] == p['beatB'] for p in control['accents'])
assert all(abs(pair['deltaMs']) > 800 for pair in control['accents'])
assert control['maxBeatGapMs'] < 2 and control['maxLeaderDeviationMs'] < 2
for key in ['forward', 'reverse']:
    turn = report[key]
    assert turn['enabled'] and len(turn['pairs']) == 3, turn
    assert len(turn['edits']) >= 2 and len(turn['shifts']) >= 3, turn
    assert min(e['by'] for e in turn['edits']) < 0 < max(e['by'] for e in turn['edits'])
    assert turn['maxLeaderDeviationMs'] < 2, turn
    for mark, pair in zip(turn['accents'], turn['pairs']):
        assert mark['kind'] == pair['kind']
        assert mark['indexA'] == mark['indexB'] == pair['leader']
        assert pair['leader'] == mark['beatB' if turn['leader'] else 'beatA']
        assert pair['follower'] == mark['beatA' if turn['leader'] else 'beatB']
assert summary['maxCueGapMs'] < 1
assert summary['maxBeatGapMs'] < 2
assert max(summary['maxAbsCentsA'], summary['maxAbsCentsB']) < 5
auto = report['automatic']
for mode in ('control', 'forward'):
    run = auto[mode]
    print(mode, run['edges'])
    for deck, markers in enumerate(run['detected']):
        assert [m['kind'] for m in markers] == ['buildup', 'drop', 'breakdown'], markers
        for m in markers:
            assert not m['manual'] and m['confidence'] >= .65
            offset = m['beat'] - auto['shapes'][deck][m['kind']]
            assert abs(offset) <= (2 if m['kind'] == 'buildup' else 0)
assert not auto['control']['enabled'] and not auto['control']['edits']
assert auto['forward']['enabled'] and len(auto['forward']['edits']) >= 2
assert [p['kind'] for p in auto['forward']['pairs']] == ['buildup', 'drop', 'breakdown']
for p in auto['forward']['pairs']:
    shape_a, shape_b = auto['shapes']
    assert p['follower'] - p['leader'] == shape_b[p['kind']] - shape_a[p['kind']]
for before, after in zip(auto['control']['edges'], auto['forward']['edges']):
    assert abs(before['deltaMs']) > 1000
    assert abs(after['deltaMs']) < 80
(root / 'evidence').mkdir(exist_ok=True)
(root / 'evidence/phrase-audio.json').write_text(json.dumps(report, indent=2) + '\n')
