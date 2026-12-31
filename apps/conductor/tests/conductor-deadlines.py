"""Exercise the exact offline player. Inject one slow graph construction, not a fake audio clock."""
import argparse, hashlib, json, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
args=argparse.ArgumentParser(description=__doc__)
args.add_argument('--baseline',type=Path,help='Original player for comparison')
options=args.parse_args()
player=(options.baseline or root/'dist/Carbon-Conductor.html').read_bytes()
errors=[]
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    page=browser.new_page(offline=True,reduced_motion='reduce',viewport={'width':1400,'height':930})
    page.on('pageerror',lambda e:errors.append(str(e.stack or e)))
    page.on('request',lambda r:errors.append(r.url[:80]))
    page.set_content(player.decode())
    page.wait_for_function("()=>window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)",timeout=60000)
    page.evaluate("""()=>{
        const t=window.t=mleko.transport;
        window.stage='initial';
        window.check={created:0,started:0,ended:0,peakActive:0,late:0,trimmed:0,byStage:{}};
        const proto=AudioBufferSourceNode.prototype, start=proto.start, stop=proto.stop;
        const create=BaseAudioContext.prototype.createBuffer, delay=BaseAudioContext.prototype.createDelay;
        BaseAudioContext.prototype.createBuffer=function(n,len,sr){
          if(n===2&&len===7680&&sr===48000)check.created++;
          return create.apply(this,arguments);
        };
        BaseAudioContext.prototype.createDelay=function(){
          if(window.slow){
            const then=performance.now();
            while(performance.now()-then<window.slow){}
            check.injectedMs=performance.now()-then;
            window.slow=0;
          }
          return delay.apply(this,arguments);
        };
        window.instants=[];
        proto.start=function(at,offset=0){
          window.ac=this.context;
          const r=check.byStage[stage]??={starts:0,late:0,trimmed:0,minLeadMs:1e6,peakActive:0};
          const ms=(at-ac.currentTime)*1000;
          r.minLeadMs=Math.min(ms,r.minLeadMs);
          if(ms<=0){r.late++;check.late++;}
          if(offset>0){r.trimmed++;check.trimmed++;}
          if(stage==='slow edit' && instants.length<16)instants.push(at);
          check.started++;r.starts++;
          const active=check.started-check.ended;
          check.peakActive=Math.max(check.peakActive,active);
          r.peakActive=Math.max(r.peakActive,active);
          this.addEventListener('ended',()=>check.ended++,{once:true});
          return start.apply(this,arguments);
        };
        proto.stop=function(at){
          if(stage==='slow edit' && check.oldStop===undefined)check.oldStop=at;
          return stop.apply(this,arguments);
        };
    }""")
    page.click('[data-action=together] button')
    page.wait_for_function('()=>t.stats.queued>=140 && t.state(0).time>1.3')
    result=page.evaluate("""async()=>{
      const wait=ms=>new Promise(done=>setTimeout(done,ms));
      const sample=()=>{
        const r=t.rowAt(),s=mleko.snapshot(r);
        if(!r.playA||!r.playB||r.reason!=='locked'||!s.stems?.conductor)throw Error('Lost locked pair');
        check.phaseError=Math.max(check.phaseError,Math.abs(s.b.beat-s.a.beat-r.shift));
      };
      check.phaseError=0;
      stage='steady';
      for(let i=0;i<35;i++){await wait(80);sample();}
      check.steady={created:check.created,started:check.started,stats:t.stats};
      stage='slow edit';window.slow=195;
      const times=Array.from({length:101},(_,i)=>t.rowAt(ac.currentTime+i/100).timeA);
      const origin=ac.currentTime;
      t.setTune(1,1);
      check.firstStart=instants[0];
      check.simultaneous=instants.length===16 && new Set(instants).size===1;
      check.crossfadeMs=(check.oldStop-check.firstStart)*1000;
      check.positionErrorMs=1000*Math.abs(t.rowAt(check.firstStart).timeA-times[Math.round(100*(check.firstStart-origin))]);
      await wait(1050);sample();
      stage='edits';
      for(let i=0;i<6;i++){
        t.seek(0,2+i*.5); t.setRate(0,i%2===0?1.035:1);
        await wait(90);sample();
      }
      await wait(1100);
      stage='stall';
      const then=performance.now();
      while(performance.now()-then<600){}
      check.stallMs=performance.now()-then;
      await wait(600);sample();
      check.running=t.stats;
      t.pause();
      for(let i=0;i<100&&check.started!==check.ended;i++)await wait(30);
      check.paused=t.stats;
      return check;
    }""")
    result.update(errors=errors,chromium=browser.version,playerSHA256=hashlib.sha256(player).hexdigest())
out=root/'evidence'/('conductor-deadlines-baseline.json' if options.baseline else 'conductor-deadlines.json')
out.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
print(json.dumps(result,indent=2))
assert not errors and result['injectedMs']>=195 and result['phaseError']<1e-6
if not options.baseline:
    assert result['late']==result['trimmed']==result['running']['misses']==0
    assert result['started']==result['ended'] and result['paused']['audioBytes']==result['paused']['activeSources']==0
    assert result['running']['reusedBuffers']>0 and result['running']['retimed']>=1
    assert result['simultaneous'] and result['crossfadeMs']>=7.9 and result['positionErrorMs']<15
