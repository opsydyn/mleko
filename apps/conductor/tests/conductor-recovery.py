"""Exercise interrupted scheduling, pause, restart and rapid changes in a real browser."""
from pathlib import Path
import hashlib
import json
import shutil

from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
errors=[]
with sync_playwright() as pw, pw.chromium.launch(executable_path=shutil.which('chromium'),
                                                  args=['--mute-audio']) as browser:
    page=browser.new_page(offline=True,viewport={'width':1180,'height':780})
    page.on('pageerror',lambda e:errors.append(str(e.stack or e)))
    page.on('request',lambda r:errors.append(r.url[:80]))
    html = (root / 'dist/Carbon-Conductor.html').read_bytes()
    page.set_content(html.decode())
    page.wait_for_function('()=>window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)')
    page.evaluate("""()=>{
      const t=window.t=mleko.transport;
      window.frozen=false;
      const set=window.setInterval;
      window.setInterval=(cb,ms,...args)=>cb===t.pump
        ?set(()=>{if(!frozen)cb(...args)},ms):set(cb,ms,...args);
      const proto=AudioBufferSourceNode.prototype,start=proto.start;
      window.phase='initial play';
      window.audit={started:0,ended:0,late:0,trimmed:0,byPhase:{}};
      proto.start=function(at,offset=0,...args){
        window.audio=this.context;
        if(window.relaunch && relaunch.length<16)relaunch.push(at);
        const lead=1000*(at-audio.currentTime);
        const part=audit.byPhase[phase]??={started:0,late:0,trimmed:0,minLeadMs:lead};
        part.minLeadMs=Math.min(part.minLeadMs,lead);
        part.started++;
        if(lead<=0){audit.late++;part.late++}
        if(offset>0){audit.trimmed++;part.trimmed++}
        audit.started++;
        this.addEventListener('ended',()=>audit.ended++,{once:true});
        return start.call(this,at,offset,...args);
      };
    }""")
    page.click('[data-action="together"] button')
    page.wait_for_function('()=>t.stats.queued>140 && t.rowAt().timeA>.85')
    data=page.evaluate("""async()=>{
      const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      const frame=()=>{
        const r=t.rowAt(),f=mleko.snapshot(r);
        if(!r.playA||!r.playB||r.reason!=='locked'||!f.stems.conductor||
          Math.abs(f.bpmA-f.bpmB)>1e-6)throw Error('Pair lost synchronization');
        if(Math.abs(f.b.beat-f.a.beat-r.shift)>1e-6)throw Error('Pair lost phase');
        return [r.timeA,r.timeB];
      };
      async function interrupt(ms){
        frozen=true;
        const before=audio.currentTime,n=t.stats.rendered,old=frame();
        await wait(ms);
        const elapsed=audio.currentTime-before;
        if(t.stats.rendered!==n)throw Error('Timer injection failed');
        const held=frame();
        frozen=false;
        window.relaunch=[];
        t.pump();
        const resume=frame(),misses=t.stats.misses;
        // Capture the exact scheduled restart separately from the JS
        // observer's position when the synchronous refill has finished.
        const head=misses && relaunch.length?t.rowAt(relaunch[0]):null;
        const scheduled=head?[head.timeA,head.timeB]:null;
        const starts=window.relaunch;
        window.relaunch=null;
        const observedAt=audio.currentTime;
        await wait(580);
        const after=frame();
        if(after[0]-resume[0]<.2)throw Error('Audio did not resume');
        return {elapsed,misses,old,held,resume,scheduled,starts,observedAt,after};
      }
      window.phase='short hold';
      const brief=await interrupt(350);
      await wait(800);
      window.phase='queue exhausted';
      const expired=await interrupt(2100);
      // Pausing the second deck must immediately release its scene.
      window.phase='solo';
      t.pause(1);
      await wait(310);
      if(!t.state(0).playing || t.state(1).playing || mleko.snapshot().stems.conductor)
        throw Error('Spurious decision with only one deck playing');
      window.phase='restart deck B';
      await t.play(1);
      await wait(410);
      frame();
      t.pause();
      const held=t.state(0).time;
      await wait(230);
      if(t.state(0).time!==held || t.stats.queued || audit.started!==audit.ended)
        throw Error('Pause retained a live source');
      // Rapid seeks and rate changes retire a chain of overlapping voices.
      window.phase='restart pair';
      await t.play();
      for(let i=0;i<6;i++){
        window.phase='rapid seek';
        t.seek(0,3+i);
        window.phase='rapid rate change';
        t.setRate(0,i%2===0?1.08:1);
        await wait(75);
        frame();
      }
      await wait(710);
      const final=frame(),stats=t.stats;
      t.pause();
      for(let i=0;i<50&&audit.started!==audit.ended;i++)await wait(40);
      return {brief,expired,stats,final,audit,queuedAfterPause:t.stats.queued};
    }""")
    data['playerSHA256'] = hashlib.sha256(html).hexdigest()
    data.update(errors=errors,chromium=browser.version)

print(json.dumps(data,indent=2))
assert not errors and data['brief']['misses']==0
assert data['expired']['elapsed']>=1.8 and data['expired']['misses']==data['stats']['misses']==1
assert len(data['expired']['starts'])==16 and len(set(data['expired']['starts']))==1
assert max(abs(x-y) for x,y in zip(data['expired']['held'],data['expired']['scheduled']))<1e-6
assert max(abs(x-y) for x,y in zip(data['expired']['held'],data['expired']['resume']))<1e-6
assert data['audit']['started']==data['audit']['ended'] and data['queuedAfterPause']==0
assert data['audit']['late']==data['audit']['trimmed']==0
path=root/'evidence/conductor-recovery.json'
path.parent.mkdir(exist_ok=True)
path.write_text(json.dumps(data,indent=2,allow_nan=False)+'\n')
