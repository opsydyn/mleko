"""Run a real-time, muted loop test on the two bundled recordings."""
from pathlib import Path
import shutil,json,sys
mode='Harmony' if '--harmony' in sys.argv else 'Phrase' if '--phrase' in sys.argv else 'Lock'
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
    if mode=='Harmony':
        # The scheduler can trim a late tile before a complete buffer underrun.
        # Observe the actual Web Audio submissions, including the launch.
        p.evaluate("""()=>{
          const audio=window.tileStats={seconds:0,trimmed:0,rateChanges:0};
          const proto=AudioBufferSourceNode.prototype,start=proto.start;
          proto.start=function(when,offset=0,...args){
            audio.seconds+=this.buffer.length/this.buffer.sampleRate;
            if(offset>0)audio.trimmed++;
            if(this.playbackRate.value!==1||this.detune.value!==0)audio.rateChanges++;
            return start.call(this,when,offset,...args);
          };
        }""")
    p.click('#together')
    p.wait_for_function('()=>mleko.transport.rowAt().timeA>.1')
    data=p.evaluate("""async harmony=>{
      const t=mleko.transport;
      const start=performance.now(),first=t.stats;
      let prev=t.rowAt(),wraps=[0,0],bad=0,samples=0,tempo=0,phase=0,queued=0;
      const drops=[];
      const tuning={statuses:{},shifts:{},changes:[],leaderChanges:0,invalid:0};
      const count=(table,key)=>table[key]=(table[key]||0)+1;
      function observe(r,f){
        const h=f.harmony,policy=mleko.plan.harmony;
        const {a,b,status,shift,outputA,outputB}=h;
        count(tuning.statuses,status);
        count(tuning.shifts,shift);
        if(h.leader!==0||h.shiftA!==0||outputA!==a.key)tuning.leaderChanges++;
        // Independently check the destination mode and interval. A gap,
        // weak key or unreachable target must release the follower to dry.
        const target=b.key<0?-1:(b.key<12?0:12)+(b.key+shift+12)%12;
        const same=(a.key<12)===(b.key<12);
        const interval=(target-a.key+24)%12;
        const valid=a.key<0||b.key<0 ? status==='unknown'&&!shift :
          Math.min(a.confidence,b.confidence)<policy.confidence ? status==='weak'&&!shift :
          status==='exact' ? target===a.key :
          status==='relative' ? !same && interval===(a.key<12?9:3) :
          status==='fifth' ? same && (interval===5||interval===7) :
          status==='limit'&&!shift;
        if(!valid||r.harmony?.shift!==shift||!h.quantized||a.manual||b.manual||!Number.isInteger(shift)||
            Math.abs(shift)>policy.limit||h.shiftB!==shift||outputB!==target)tuning.invalid++;
        const prev=tuning.changes.at(-1);
        if(prev?.keyA!==a.key||prev.keyB!==b.key||prev.status!==status||prev.shift!==shift)
          tuning.changes.push({elapsed:+((performance.now()-start)/1000).toFixed(3),
            keyA:a.key,keyB:b.key,status,shift,outputA,outputB});
      }
      let wasDrop=false;
      do{
        const r=t.rowAt(),f=mleko.snapshot(r);
        if(harmony)observe(r,f);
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
        ...(harmony?{tuning,tiles:window.tileStats}:{}),
        maxBufferedRows:queued,scheduledSeconds:(stats.rendered-first.rendered)/100,stats};
    }""",mode=='Harmony')
    data.update(chromium=browser.version,errors=errors)
print(json.dumps(data,indent=2))
assert not errors and data['unlocked']==0 and data['stats']['misses']==0
assert data['maxGridPhaseError']<1e-7 and data['maxTempoDifference']<1e-6
assert data['maxBufferedRows']<180 and min(data['wraps'])>=2 and data['scheduledSeconds']>85
if mode in ('Phrase','Harmony'):assert len(data['drops'])>=3
if mode=='Harmony':
    tuning,tiles=data['tuning'],data['tiles']
    assert not tiles['trimmed'] and not tiles['rateChanges']
    assert abs(tiles['seconds']-2*data['stats']['rendered']/100)<1e-6
    assert not tuning['leaderChanges'] and not tuning['invalid']
    assert {'exact','relative','fifth','unknown'}<=tuning['statuses'].keys()
    shifts=list(map(int,tuning['shifts']))
    assert min(shifts)<0<max(shifts) and 0 in shifts
    for key in ('keyA','keyB'):
        assert len({row[key] for row in tuning['changes'] if row[key]>=0})>=2
(root/f'evidence/{mode.lower()}-soak.json').write_text(json.dumps(data,indent=2)+'\n')

