"""Drive the unmodified player through both leads with the actual bundled pair."""
import hashlib
import json
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
html=(root/'dist/Carbon-Relay.html').read_bytes()
out=root/'evidence'
data=dict(playerSHA256=hashlib.sha256(html).hexdigest(),errors=[],requests=[],runs=[])
watch="""()=>{
 const t=mleko.transport, plan=mleko.plan, {from,to,duration}=plan.transition;
 const initial=mleko.snapshot().handoff;
 const reference=initial.relay.schedule;
 const log=window.log={from,to,pair:initial.pair,schedule:reference,starts:0,ended:0,late:0,gaps:0,trimmed:0,
    phases:[],visited:[0,0,0,0],overlapRows:0,wrong:0,error:0,checked:0,stale:0,last:null};
 function inspect(at){
   const r=t.rowAt(at+1e-8),f=mleko.snapshot(r),h=f.handoff;
   if(!h?.relay||!f.stems.relay||JSON.stringify(h.relay.schedule)!==JSON.stringify(reference)){
     log.stale++;return;
   }
   const {beat,weights:w}=h.relay;
   if(log.phases.at(-1)!==h.phase)log.phases.push(h.phase);
   if(h.leader!==(h.phase==='landed'?to:from)||beat+1e-6<log.last)log.wrong++;
   if(h.phase==='mixing')log.overlapRows++;
   for(let k=0;k<4;k++){
     const l=reference[k], a=w[4*from+k],b=w[4*to+k];
     if(beat<=l.start && (a!==1||b!==0))log.wrong++;
     if(beat>=l.start+l.fade && (a!==0||b!==1))log.wrong++;
     if(beat>l.start&&beat<l.start+l.fade)log.visited[k]++;
   }
   for(let k=0;k<8;k++){
     const part=plan.stems[k],{levels,gains,lights}=f.stems;
     const target=w[k]*part.gain*(part.by<0?1:1-part.duck*w[part.by]*levels[part.by]*plan.stems[part.by].gain);
     log.error=Math.max(log.error,Math.abs(gains[k]-target),Math.abs(lights[k]-target*levels[k]*part.depth),
       Math.abs(f.stems.relay.weights[k]-w[k]));
   }
   log.last=beat;log.checked++;
 }
 let previous;
 const proto=AudioBufferSourceNode.prototype, start=proto.start;
 proto.start=function(at,offset=0,...args){
   const lane=log.starts++%16;
   if(lane===0 && previous!==undefined && Math.abs(at-previous-.16)>1e-7)log.gaps++;
   if(lane!==0&&at!==previous)log.gaps++;
   if(at<=this.context.currentTime)log.late++;
   if(offset)log.trimmed++;
   this.addEventListener('ended',()=>log.ended++,{once:true});
   previous=at;
   const ok=start.call(this,at,offset,...args);
   if(lane===15)for(let j=0;j<16;j++)inspect(at+j/100);
   return ok;
 };
 window.finish=async()=>{
   log.stats=t.stats;
   log.landing=mleko.snapshot().handoff.relay;
   t.pause();
   for(let i=0;i<100 && log.starts>log.ended;i++)await new Promise(done=>setTimeout(done,25));
   log.paused=t.stats;proto.start=start;
   return log;
 };
}"""

with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    data['chromium']=browser.version
    p=browser.new_page(offline=True,viewport={'width':1512,'height':1030})
    p.on('pageerror',lambda e:data['errors'].append(str(e.stack or e)))
    p.on('request',lambda r:data['requests'].append(r.url[:100]))
    p.set_content(html.decode())
    js,wait=p.evaluate,p.wait_for_function
    wait("()=>window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)",timeout=60000)
    for lead in [0,1]:
        if lead:
            js('mleko.transport.restartPair()')
            p.click('#deck1 .hwLead button')
        assert js('mleko.plan.master')==lead
        h=js('mleko.snapshot().handoff')
        print('Leader',lead,'matched',h and h.get('pair'),flush=True)
        assert h and h.get('relay') and h['pair']
        p.click('#phraseBar')
        p.mouse.move(1,1)
        if not lead:
            label=p.get_attribute('#bridgeCurve','aria-label')
            p.screenshot(path=out/'ConductorRelayMap.png')
            p.locator('.pairLine').last.hover()
            assert label!=p.get_attribute('#bridgeCurve','aria-label')
            p.locator('.pairLine').first.hover()
            assert label==p.get_attribute('#bridgeCurve','aria-label')
        p.locator('.pairLine button').first.click()
        p.mouse.move(0,0)
        js(watch)
        p.click('[data-action=together] button')
        wait("()=>mleko.transport.rowAt().handoff?.relay.beat>5.2",timeout=16000)
        if not lead:
            p.mouse.move(1,1)
            p.screenshot(path=out/'ConductorRelayLive.png',full_page=True)
        wait("()=>mleko.transport.rowAt().handoff?.phase==='landed'",timeout=15000)
        p.wait_for_timeout(360)
        run=js('finish()')
        data['runs'].append(run)
        print({k:v for k,v in run.items() if k not in ('landing','schedule','pair','paused','stats')},flush=True)
        assert run['checked']==run['starts']==run['ended'] and run['checked']>640,run
        assert run['late']==run['stale']==run['wrong']==run['trimmed']==run['gaps']==run['stats']['misses']==0,run
        assert run['error']<1e-7 and min(run['visited'])>5 and run['phases'][-2:]==['mixing','landed'],run
        assert run['paused']['queued']==run['paused']['activeSources']==0
        assert run['landing']['weights']==([1]*4*lead+[0]*4+[1]*4*(1-lead))
    assert not data['requests'] and not data['errors'],data
(out/'conductor-relay-live.json').write_text(json.dumps(data,indent=2,allow_nan=False)+'\n')
