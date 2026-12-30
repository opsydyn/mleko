"""Check the cue tap on the shipped Blood/WASM transport during a handoff.

The two synthetic decks occupy separate channels. Compare a normal stereo
render with a quad render carrying deck B in the headphones. The cue must
already contain B while its main level is still silent.
"""
import hashlib
import json
from pathlib import Path
import re
import shutil

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
player = (root / 'dist/Carbon-Cue.html').read_bytes()
module = player.decode().split('<script type="module">', 1)[1]
end = module.index('\n', module.index('const engine=await makeEngine(binary,'))
module = module[:end] + '\nwindow.fixture={engine,createLockedTransport};'
score = '''score "Cue probe" {
  source dawn : Deck = local(ink: ice, trim: 0.85, tempo: 120bpm, origin: 0ms)
  source dusk : Deck = local(ink: peach, trim: 0.6, tempo: 120bpm, origin: 0ms)
  carbon(master: dawn, cycle: 8beat) {
    lock(dusk, to: dawn, pitch: preserve, offset: 0beat, enabled: true)
    phrase(length: 8beat, search: 16beat, confidence: 0.75, enabled: true)
    cue(dawn.drop, at: 12beat)
    cue(dusk.drop, at: 12beat)
    harmony(mode: compatible, limit: 3st, confidence: 0.55, change: 4beat, enabled: true)
    key(dawn, at: 0beat, value: C_major)
    key(dusk, at: 0beat, value: C_major)
    transition(dawn, to: dusk) {
      anticipate: 16beat duration: 8beat arrive: drop harmony: compatible
      tension: gradual bass: blend resolve: native_key enabled: true
    }
    at(0beat, mix: 0.5, pull: 0.5, scatter: 0.3)
  }
}'''
lanes = '\n'.join(re.findall(r'^ *stem\(.*\)$', (root / 'Cue.mleko').read_text(), re.MULTILINE))
assert lanes.count('stem(') == 8
relay = score.replace('    transition(', lanes + """
    timbre(formants: 0.85, bass: 0.9, transients: 0.8, enabled: true)
    transition(""").replace('    at(0beat, mix:', """    relay(vocals, mode: auto, at: 1beat, window: 1beat, fade: 1beat)
    relay(drums, mode: auto, at: 3beat, window: 1beat, fade: 1beat)
    relay(bass, mode: fixed, at: 5beat, window: 2beat, fade: 0.5beat)
    relay(harmony, mode: blend, at: 6.375beat, window: 0.5beat, fade: 1.5beat)
    at(0beat, mix:""")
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
    measure = """async ([source,tune])=>{
      const {engine,createLockedTransport} = fixture;
      const sr=48000, length=8*sr;
      const silence=new Float32Array(length);
      const layers=[0,1].map(i=>[373,881,67,1709].map(f=>Float32Array.from({length},
        (_,k)=>.044*Math.sin(2*Math.PI*(f+10*i)*k/sr))));
      const splits=layers.map((channels,d)=>({
        parts:channels.map(t=>d?{left:silence,right:t}:{left:t,right:silence}),
        at:()=>[.45,.54,.6,.55]
      }));
      const buffers=[0,1].map(i=>{
        const b = new AudioBuffer({length,sampleRate:sr,numberOfChannels:2});
        const tone=b.getChannelData(i);
        for(const part of layers[i])for (let n=0;n<length;n++) tone[n]+=part[n];
        return b;
      });
      const scans=await Promise.all(buffers.map((b,d)=>engine.scanDeck(d,b)));
      const plan=engine.compile(source);
      if(!plan.ok)throw Error(plan.message);
      const grids=scans.map((s,d)=>s.gridFor(plan.decks[d],plan));
      function evaluate(ta,tb,pa,pb,ra,rb,row) {
        const a=scans[0].signals(grids[0],ta,pa,ra), b=scans[1].signals(grids[1],tb,pb,rb);
        return {...engine.carbon.frame({a,b,mix:-1,handoff:row?.handoff},plan),bpmA:a.bpm,bpmB:b.bpm};
      }
      async function render(quad) {
        const ctx=new OfflineAudioContext(quad?4:2,length,sr);
        const clock=new Proxy(ctx,{get(obj,key){
          if(key==='state')return 'running';
          const v=obj[key];return typeof v==='function'?v.bind(obj):v;
        }});
        const t=createLockedTransport(clock,evaluate,()=>{},engine);
        if (quad) {
          const {phones,meter}=t.enablePerformance();
          await meter.ready;
          phones.configure({mode:'four',level:.5,pfl:[false,true]});
        }
        buffers.forEach((b,d)=>t.load(d,b,grids[d],plan.stems?splits[d]:undefined));
        if(tune)t.setTune(1,tune);
        if(!await t.play())throw Error('Could not start transport');
        if(plan.stems && !t.rowAt().handoff.relay) throw Error('Missing stem relay');
        const start=Math.round(t.stats.leadMs*sr/1000)-t.stats.rendered*(sr/100);
        const pauses=Array.from({length:63},(_,i)=>ctx.suspend((i+1)/8));
        const result=ctx.startRendering();
        const phases=[];
        for(const stop of pauses){
          await stop;
          t.pump();
          const phase=t.rowAt().handoff?.phase;
          if(phase!==phases.at(-1)) phases.push(phase);
          await ctx.resume();
        }
        const output=await result, stats=t.stats;
        t.dispose();
        if(stats.misses||stats.lateStarts||stats.launches!==1||phases.join()!=='waiting,mixing,landed')
          throw Error('Unexpected transport state '+JSON.stringify({stats,phases}));
        return {start,phases,pcm:Array.from({length:output.numberOfChannels},(_,i)=>output.getChannelData(i))};
      }
      const baseline=await render(false), test=await render(true);
      function delta(other) {
        let peak=0;
        for(let i=0;i<2;i++) for(let n=0;n<length;n++)
          peak=Math.max(peak,Math.abs(baseline.pcm[i][n]-other.pcm[i][n]));
        return peak;
      }
      // Chromium can sum parallel stem inputs in a different float32 order
      // even between two ordinary stereo runs. Check that noise floor too.
      const mainError=delta(test), repeatError=plan.stems?delta(await render(false)):0;
      if(!(mainError<=(plan.stems?3e-7:0) && repeatError<=3e-7))
        throw Error('Master changed with PFL '+mainError);
      const [a,b,left,right]=test.pcm;
      // Compare every settled sample with the source, allowing for the
      // compressor look-ahead. A and B have different, non-unity main trims.
      const at=test.start+Math.floor(.006*sr);
      let input=buffers[1].getChannelData(1), correctionPeak=0;
      if(tune){
        // Compare the four routed parts and their corrections to a separate
        // unsplit Blood projection of B. No transport or relay on this path.
        input=new Float32Array(length);
        const deck=engine.stretchDeck(1,buffers[1]);
        for(let k=0;k<length;k+=8*deck.hop){
          const pos=Array.from({length:8},(_,j)=>(k+j*deck.hop)/sr);
          const [,dry,,diff]=deck.render(pos,true,pos.map(()=>tune),true,plan.timbre,true);
          for(let j=0;j<dry.length;j++){
            input[k+j]=dry[j]+diff[j];
            correctionPeak=Math.max(correctionPeak,Math.abs(diff[j]));
          }
        }
        if(!(correctionPeak>.001))throw Error('Missing timbre correction');
      }
      function window(start,end) {
        let mainA=0,mainB=0,cueB=0,leak=0,error=0;
        for(let i=start*sr;i<end*sr;i++){
          const n=at+i;
          mainA=Math.max(mainA,Math.abs(a[n])); mainB=Math.max(mainB,Math.abs(b[n]));
          cueB=Math.max(cueB,Math.abs(right[n])); leak=Math.max(leak,Math.abs(left[n]));
          error=Math.max(error,Math.abs(right[n]-.5*input[i]));
        }
        if(!(error<2e-6 && leak===0 && cueB>.07))
          throw Error('Cue tap '+JSON.stringify({start,end,error,leak,cueB}));
        return {start,end,mainA,mainB,cueB,leak,error};
      }
      const waiting=window(.25,2),mixing=window(2,6),landed=window(6.25,7.5);
      if(!(waiting.mainA>.04 && waiting.mainB<1e-6 && mixing.mainA>.04 && mixing.mainB>.04 &&
          landed.mainA<1e-6 && landed.mainB>.04)) throw Error('Wrong handoff '+JSON.stringify({waiting,mixing,landed}));
      return {sampleRate:sr,frames:length,phases:test.phases,tune,correctionPeak,mainError,repeatError,waiting,mixing,landed};
    }"""
    report = {'dry': page.evaluate(measure, [score, 0]),
              'relayWithTimbre': page.evaluate(measure, [relay, 2])}
    report.update(playerSHA256=hashlib.sha256(player).hexdigest(),errors=errors,chromium=browser.version)
assert not errors, errors
result=json.dumps(report,indent=2,allow_nan=False)+'\n'
(root / 'evidence').mkdir(exist_ok=True)
(root / 'evidence/conductor-cue-tap.json').write_text(result)
print(result)
