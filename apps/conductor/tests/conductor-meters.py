"""Check pre-master stereo taps against known PCM and an untapped render."""
import hashlib
import json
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
rules = '\n'.join(re.findall(r'^ *stem\(.*\)$', (root/'Conductor.mleko').read_text(), re.MULTILINE))
score = '''score "DeckMeters" {
  source dawn : Deck = local(ink: ice, trim: 1, tempo: 120bpm, origin: 0ms)
  source dusk : Deck = local(ink: peach, trim: 1, tempo: 120bpm, origin: 0ms)
  carbon(master: dawn, cycle: 16beat) {
    lock(dusk, to: dawn, pitch: preserve, offset: 0beat, enabled: true)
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
    page.evaluate('window.setInterval=()=>0')
    page.add_script_tag(content=library)
    report = page.evaluate(r"""async ([binary,score])=>{
      const engine=await makeEngine(Uint8Array.from(atob(binary),c=>c.charCodeAt(0)),{events:[],kicks:[]});
      const sr=48000, length=5*sr, seconds=4, readings=[];
      const samples=a=>Float32Array.from({length},(_,i)=>a*Math.sin(2*Math.PI*i/96));
      const silence=samples(0);
      // Distinct levels on all four channels, left on vocals and right on drums.
      // 500 Hz is exactly 125 periods per quarter-second echo.
      const decks=[[.4,-.2],[.1,-.3]].map(([left,right])=>{
        const buffer=new AudioBuffer({numberOfChannels:2,sampleRate:sr,length});
        buffer.copyToChannel(samples(left),0);
        buffer.copyToChannel(samples(right),1);
        const parts=[{left:samples(left),right:silence},{left:silence,right:samples(right)},
          {left:silence,right:silence},{left:silence,right:silence}];
        return {buffer,split:{parts,at:()=>[.4,.2,0,0]}};
      });
      const scans=await Promise.all(decks.map(({buffer},d)=>engine.scanDeck(d,buffer)));
      function compile(text){
        const plan=engine.compile(text);
        if(!plan.ok || plan.stems?.length!==8)throw Error(plan.message||'Invalid stems');
        return plan;
      }
      async function render(meters){
        const plan=compile(score);
        const grids=scans.map((scan,i)=>scan.gridFor(plan.decks[i],plan));
        const ctx=new OfflineAudioContext(2,sr*seconds,sr);
        const clock=new Proxy(ctx,{get(target,key){
          if(key==='state')return 'running';
          const v=target[key];
          return typeof v==='function'?v.bind(target):v;
        }});
        // Calibrated gain at the input to the real dry/echo graph.
        const gains={gainA:.5,wetA:.25,gainB:.75,wetB:0,bpmA:120,bpmB:120,delayA:.5,delayB:.5};
        const t=createLockedTransport(clock,()=>gains,()=>{},engine);
        decks.forEach(({buffer,split},i)=>t.load(i,buffer,grids[i],split));
        const check=(event,expected=[0,0,0,0])=>{
          const levels=[...t.levels(0),...t.levels(1)];
          if(!meters)expected=[0,0,0,0];
          const error=Math.max(...levels.map((v,i)=>Math.abs(v-expected[i])));
          if(!(error<1e-5))throw Error(event+' expected '+expected+', measured '+levels);
          if(meters)readings.push({event,levels,error});
        };
        check('initial');
        if(meters){t.enableMeters();t.enableMeters();}
        await t.play();
        const solo=score.replace('solo: false','solo: true');
        const pauses=Array.from({length:seconds*8-1},(_,i)=>ctx.suspend((i+1)/8));
        const rendering=ctx.startRendering();
        for(const [i,pause] of pauses.entries()){
          await pause;
          t.pump();
          switch(i+1){
            case 2: check('dry',[.2,.1,.075,.225]);break;
            case 4: check('dry and echo',[.3,.15,.075,.225]);t.volume=0;break;
            case 5: check('master muted',[.3,.15,.075,.225]);t.volume=.72;
              t.configure(compile(solo),grids);break;
            case 6: check('solo and echo tail',[.3,.05,.075,.225]);break;
            case 9: check('solo',[.3,0,.075,.225]);
              t.configure(compile(solo.replace('mute: false','mute: true')),grids);break;
            case 13: check('muted solo',[0,0,.075,.225]);
              t.configure(compile(score),grids);gains.gainB=0;t.refresh();break;
            case 17: check('crossfader cut',[.3,.15,0,0]);
              gains.gainB=.75;t.seek(0,.25);break;
            case 21: check('replacement voice',[.3,.15,.075,.225]);t.pause(1);break;
            case 23: check('B paused',[.2,.1,0,0]);t.pause();check('stopped');break;
            case 24: await t.play();check('restart preroll');break;
            case 28: check('restart',[.3,.15,.075,.225]);
              gains.gainA=2.5;t.refresh();break;
            case 30: check('over full scale',[1.1,.55,.075,.225]);break;
          }
          await ctx.resume();
        }
        const output=await rendering;
        t.pause();
        check('both paused');
        if(t.stats.misses)throw Error('Scheduling gap');
        return output;
      }
      const reference=await render(false);
      // Summing overlapping replacement voices can vary by float32 rounding
      // even across two unmetered offline renders. Check both deltas.
      function compare(other){
        let maxError=0, peak=0;
        for(let k=0;k<2;k++){
          const a=reference.getChannelData(k), b=other.getChannelData(k);
          for(let i=0;i<a.length;i++){
            maxError=Math.max(maxError,Math.abs(a[i]-b[i]));
            peak=Math.max(peak,Math.abs(a[i]));
          }
        }
        if(!(peak>0 && maxError<=4*2**-23))throw Error('Output mismatch '+maxError);
        return maxError;
      }
      const baselineMaxError=compare(await render(false));
      const meteredMaxError=compare(await render(true));
      return {sampleRate:sr,comparedSamples:reference.length*2,baselineMaxError,meteredMaxError,readings};
    }""", [binary, score])
    report.update(chromium=browser.version,errors=errors,playerSHA256=hashlib.sha256(player).hexdigest())
assert not errors,errors
print(json.dumps(report,indent=2))
(root / 'evidence/conductor-meters.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
