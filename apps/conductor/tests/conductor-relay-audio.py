"""Measure the packaged Relay mixer in muted OfflineAudioContext.

Eight diagnostic carriers distinguish all four roles and both directions.
The fixture supplies known split PCM and the corresponding pre-mix levels,
so this checks the handoff and its production graph independently of the
separator. The comparison uses the requested cues and independent gain
curves, never the player's reported bus gains. No audio leaves the page.
"""
import hashlib
import json
from pathlib import Path
import re
import shutil

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
player = (root / "dist/Carbon-Relay.html").read_bytes()
# Run the shipped module, stopping immediately after engine creation.
# Expose its graph constructors without starting the live app or demos.
module = player.decode().split('<script type="module">', 1)[1]
end = module.index('\n', module.index('const engine=await makeEngine(binary,'))
module = module[:end] + '\nwindow.fixture={engine,createLockedTransport,createCarbonOutput};'
score = (root / "StemRelay.mleko").read_text()
lanes = '\n'.join(re.findall(r'^ *stem\(.*\)$', score, re.MULTILINE))
assert lanes.count('stem(') == 8
diagnostic = '''score "Relay meter" {
  source dawn : Deck = local(ink: ice, trim: 0.85, tempo: 120bpm, origin: 0ms)
  source dusk : Deck = local(ink: peach, trim: 0.73, tempo: 120bpm, origin: 0ms)
  carbon(master: LEADER, cycle: 8beat) {
    lock(FOLLOWER, to: LEADER, pitch: preserve, offset: 0beat, enabled: true)
    phrase(length: 8beat, search: 16beat, confidence: 0.75, enabled: true)
    cue(dawn.drop, at: 12beat)
    cue(dusk.drop, at: 12beat)
    harmony(mode: compatible, limit: 3st, confidence: 0.55, change: 4beat, enabled: true)
    key(dawn, at: 0beat, value: C_major)
    key(dusk, at: 0beat, value: C_major)
''' + lanes + '''
    transition(LEADER, to: FOLLOWER) {
      anticipate: 16beat duration: 8beat arrive: drop harmony: compatible
      tension: gradual bass: exchange resolve: native_key enabled: true
    }
    relay(vocals, mode: auto, at: 1beat, window: 1beat, fade: 1beat)
    relay(drums, mode: auto, at: 3beat, window: 1beat, fade: 1beat)
    relay(bass, mode: fixed, at: 5beat, window: 2beat, fade: 0.5beat)
    relay(harmony, mode: blend, at: 6.375beat, window: 0.5beat, fade: 1.5beat)
    at(0beat, mix: 0.17, pull: 0.5, scatter: 0.3)
  }
}'''
errors = []
with sync_playwright() as pw, pw.chromium.launch(
        executable_path=shutil.which('chromium'), args=['--mute-audio']) as browser:
    page = browser.new_page(offline=True)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda request: errors.append(request.url[:80]))
    page.evaluate('window.setInterval=()=>0')
    page.add_script_tag(type='module',content=module)
    page.wait_for_function('()=>!!window.fixture')
    report = page.evaluate("""async source=>{
      const {engine,createLockedTransport,createCarbonOutput}=fixture;
      const sr=48000, hop=sr/100, length=8*sr;
      const frequencies=[370,830,70,1610], roles=['vocals','drums','bass','harmony'];
      const silence=new Float32Array(length);
      // Calibrate gain and lookahead from a pulse through the real guard.
      const ref=new OfflineAudioContext(2,sr,sr), pulse=ref.createBufferSource();
      pulse.buffer=ref.createBuffer(2,sr,sr);
      pulse.buffer.getChannelData(0)[sr/2]=.25;
      pulse.connect(createCarbonOutput(ref).master);
      pulse.start(0);
      const x=(await ref.startRendering()).getChannelData(0);
      const first=x.findIndex(v=>v>.001), latency=first-sr/2;
      const scale=[.85,.73].map(trim=>trim*x[first]/.25);
      if(latency<0||!(scale[0]>0))throw Error('Output calibration failed');
      const smooth=u=>{u=Math.min(1,Math.max(0,u));return u*u*(3-2*u)};
      async function run(from,attack){
        const names=['dawn','dusk'],to=1-from;
        const plan=engine.compile(source.replaceAll('LEADER',names[from]).replaceAll('FOLLOWER',names[to]));
        if(!plan.ok||!plan.relay)throw Error(plan.message||'Missing relay');
        // At 120 BPM, a 12-beat cue and 8-beat bridge start the transfer
        // after 2 seconds. A single incoming drum attack shifts the fade.
        function levels(d,t){
          return [.54,d===from?.45:(2*t-4<attack?.17:.95),.66,.55];
        }
        const tones=names.map((_,d)=>frequencies.map((hz,j)=>Float32Array.from({length},(_,k)=>
          .034*levels(d,k/sr)[j]*Math.sin(2*Math.PI*hz*k/sr))));
        const buffers=tones.map((channels,d)=>{
          const b=new AudioBuffer({length,sampleRate:sr,numberOfChannels:2});
          const lane=b.getChannelData(d);
          for(const t of channels)for(let k=0;k<length;k++)lane[k]+=t[k];
          return b;
        });
        const splits=tones.map((channels,d)=>({
          parts:channels.map(t=>d?{left:silence,right:t}:{left:t,right:silence}),
          at:t=>levels(d,t)
        }));
        const scans=await Promise.all(buffers.map((b,d)=>engine.scanDeck(d,b)));
        const grids=scans.map((s,d)=>s.gridFor(plan.decks[d],plan));
        const evaluate=(ta,tb,pa,pb,ra,rb,row)=>{
          const a=scans[0].signals(grids[0],ta,pa,ra), b=scans[1].signals(grids[1],tb,pb,rb);
          return {...engine.carbon.frame({a,b,mix:-1,handoff:row?.handoff},plan),bpmA:a.bpm,bpmB:b.bpm};
        };
        const ctx=new OfflineAudioContext(2,length,sr);
        const clock=new Proxy(ctx,{get(obj,key){
          if(key==='state')return 'running';
          const v=obj[key];return typeof v==='function'?v.bind(obj):v;
        }});
        const t=createLockedTransport(clock,evaluate,()=>{},engine);
        buffers.forEach((b,d)=>t.load(d,b,grids[d],splits[d]));
        if(!await t.play())throw Error('Play failed');
        const initial=t.rowAt(), schedule=initial.handoff?.relay?.schedule;
        if(!schedule)throw Error('Missing schedule '+JSON.stringify(initial.handoff));
        const launch=Math.round(t.stats.leadMs*sr/1000)-t.stats.rendered*hop;
        const stops=Array.from({length:63},(_,i)=>ctx.suspend((i+1)/8));
        const rendered=ctx.startRendering();
        const phases=[];
        for(const stop of stops){
          await stop;
          t.pump();
          const row=t.rowAt(),h=row.handoff;
          if(!h||h.relay?.schedule!==schedule)throw Error('Lost handoff or replanned a lane');
          if(h.phase!==phases.at(-1)?.phase)phases.push({phase:h.phase,leader:h.leader});
          await ctx.resume();
        }
        const output=await rendered,stats=t.stats;
        t.pause();
        const pcm=[0,1].map(d=>output.getChannelData(d).subarray(launch+latency));
        if(stats.misses||stats.lateStarts||pcm.some(x=>!x.every(Number.isFinite)))
          throw Error('Invalid output');
        const starts=[1,attack-.5,5,6.375], fades=[1,1,.5,1.5];
        const curves=['space','impact','blend','blend'];
        const expected=roles.map((role,i)=>({role,start:starts[i],curve:curves[i],fade:fades[i]}));
        for(const [i,lane] of expected.entries()){
          for(const key in lane)if(schedule[i][key]!==lane[key])
            throw Error('Wrong decision '+JSON.stringify({expected,schedule}));
        }
        // Independent reference at 100 Hz. Web Audio linearly interpolates
        // adjacent gain rows. Compare every output frame, including fades.
        function weights(k){
          const beat=2*k/sr-4;
          const w=[[],[]];
          for(let j=0;j<4;j++){
            const u=Math.max(0,Math.min(1,(beat-starts[j])/fades[j]));
            const impact=smooth(smooth(u*(2-u))), a=smooth(u)*Math.PI/2;
            w[from][j]=j===0?smooth(1-2*u):j===1?1-impact:Math.cos(a);
            w[to][j]=j===0?smooth(2*u-1):j===1?impact:Math.sin(a);
          }
          return w;
        }
        let peak=0,sse=0,compared=0;
        const checks=Array.from({length:6},()=>({peak:0,count:0}));
        for(let pos=sr/4;pos<7*sr;pos+=hop){
          const a=weights(pos),b=weights(pos+hop);
          const section=pos<2*sr?0:pos>=6*sr?5:1+Math.floor(pos/sr-2);
          for(let d=0;d<2;d++)for(let k=pos;k<pos+hop;k++){
            let ref=0;
            for(let j=0;j<4;j++)ref+=tones[d][j][k]*(a[d][j]+(b[d][j]-a[d][j])*(k-pos)/hop);
            const delta=Math.abs(pcm[d][k]-ref*scale[d]);
            peak=Math.max(peak,delta);sse+=delta*delta;compared++;
            checks[section].count++;checks[section].peak=Math.max(checks[section].peak,delta);
          }
        }
        return {from,to,attack,schedule,phases,stats,launch,compared,peak,rms:Math.sqrt(sse/compared),checks};
      }
      const runs=[];
      for(const d of [0,1])for(const attack of [3,4])runs.push(await run(d,attack));
      return {sampleRate:sr,latency,frequencies,roles,runs};
    }""", diagnostic)
    report.update(playerSHA256=hashlib.sha256(player).hexdigest(), errors=errors,
                  chromium=browser.version, score=diagnostic,
                  measurement='Synthetic split carriers in the packaged production graph, before, during and after the transition. Left is deck A and right is deck B. Only the incoming drum attack moves.')
assert not errors, errors
for row in report['runs']:
    assert [h['phase'] for h in row['phases']]==['waiting','mixing','landed'],row
    assert [h['leader'] for h in row['phases']]==[row['from'],row['from'],row['to']],row
    assert row['compared']==648000 and row['peak']<2e-6, row
    print(row['from'],row['attack'],row['schedule'][1]['start'],row['peak'])
path=root/'evidence/conductor-relay-audio.json'
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
