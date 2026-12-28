"""Run a real-time, muted loop test on the two bundled recordings."""
from pathlib import Path
import shutil,json,sys
mode='Phrase' if '--phrase' in sys.argv else 'Lock'
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
errors=[]
with sync_playwright() as pw,pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--mute-audio']) as browser:
    p=browser.new_page(offline=True,viewport={'width':1024,'height':720})
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda r:errors.append(r.url[:80]))
    p.set_content((root/f'dist/Carbon-{mode}.html').read_text())
    p.wait_for_function('()=>window.mleko && !mleko.busy && mleko.deck(0) && mleko.deck(1)')
    p.click('#deck0 .loop')
    p.click('#deck1 .loop')
    p.click('#together')
    p.wait_for_function('()=>mleko.transport.rowAt().timeA>.1')
    data=p.evaluate("""async ()=>{
      const t=mleko.transport;
      const start=performance.now(),first=t.stats;
      let prev=t.rowAt(),wraps=[0,0],bad=0,samples=0,tempo=0,phase=0,queued=0;
      const drops=[];
      let wasDrop=false;
      do{
        const r=t.rowAt(),f=mleko.snapshot(r);
        if(r.reason!=='locked')bad++;
        if(prev.timeA-r.timeA>5)wraps[0]++;
        if(prev.timeB-r.timeB>5)wraps[1]++;
        const shared=f.a.section==='drop' && f.b.section==='drop' &&
          Math.abs(f.a.beat-31)<1 && Math.abs(f.b.beat-44)<1;
        if(shared&&!wasDrop)drops.push({a:f.a.beat,b:f.b.beat,elapsed:(performance.now()-start)/1000});
        wasDrop=shared;
        const diff=f.b.beat-f.a.beat;
        phase=Math.max(phase,Math.abs(diff-Math.round(diff)));
        tempo=Math.max(tempo,Math.abs(f.bpmA-f.bpmB));
        queued=Math.max(queued,t.stats.queued);
        samples++;prev=r;
        await new Promise(resolve=>setTimeout(resolve,40));
      }while(performance.now()-start<90000);
      const seconds=(performance.now()-start)/1000,stats=t.stats;
      t.pause();
      return {seconds,samples,wraps,drops,unlocked:bad,maxGridPhaseError:phase,maxTempoDifference:tempo,
        maxBufferedRows:queued,scheduledSeconds:(stats.rendered-first.rendered)/100,stats};
    }""")
    data.update(chromium=browser.version,errors=errors)
print(json.dumps(data,indent=2))
assert not errors and data['unlocked']==0 and data['stats']['misses']==0
assert data['maxGridPhaseError']<1e-7 and data['maxTempoDifference']<1e-6
assert data['maxBufferedRows']<180 and min(data['wraps'])>=2 and data['scheduledSeconds']>85
if mode=='Phrase':assert len(data['drops'])>=3
(root/f'evidence/{mode.lower()}-soak.json').write_text(json.dumps(data,indent=2)+'\n')

