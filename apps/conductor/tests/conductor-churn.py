"""Offline lifecycle test. Chromium GC and weak references measure reachability,
not process RSS, native decoder memory, device latency or audible quality."""
import argparse
from pathlib import Path
import hashlib
import json
import shutil
import time
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--baseline', action='store_true', help='Measure the prior selector release')
parser.add_argument('--player', type=Path, help='Override the player path, e.g. the original selector HTML')
args = parser.parse_args()
baseline = args.baseline
build = root.parent/'mleko-prism-carbon-selector' if baseline else root
player = (args.player or build/'dist/Carbon-Conductor.html').read_bytes()
score = (root/'Conductor.mleko').read_text()
plain = (root/'Carbon.mleko').read_text()
start = time.monotonic()
report = dict(playerSHA256=hashlib.sha256(player).hexdigest(), baseline=baseline,
              errors=[], requests=[], snapshots=[], auditions=[],
              measurement='Post-GC JS wrapper reachability and Chromium heap byte estimates. '
                          'Storage includes unrelated buffers. Neither RSS nor audio driver memory.')

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'), args=['--mute-audio']
) as browser:
    report['chromium'] = browser.version
    p = browser.new_page(offline=True, viewport=dict(width=1320,height=910), reduced_motion='reduce')
    cdp = p.context.new_cdp_session(p)
    p.set_default_timeout(18000)
    p.on('pageerror',lambda e: report['errors'].append(str(e.stack or e)))
    p.on('request',lambda r: report['requests'].append(r.url[:120]))
    js, wait = p.evaluate, p.wait_for_function
    js("""()=>{
      // Store only weak references to the browser's real decoded buffers.
      const decoded=[], components=[];
      const context=OfflineAudioContext.prototype, decode=context.decodeAudioData;
      context.decodeAudioData=async function(...args){
        const pcm=await decode.apply(this,args);
        decoded.push(new WeakRef(pcm));
        return pcm;
      };
      window.traceComponents=parts=>{
        // Read only own data descriptors. A lazy residual getter must not be materialised.
        const arrays=new Set();
        for(const part of parts)for(const side of ['left','right']){
          const lane=Object.getOwnPropertyDescriptor(part,side)?.value;
          if(lane instanceof Float32Array)arrays.add(lane);
        }
        components.push(...Array.from(arrays,a=>new WeakRef(a)));
      };
      window.inventory=()=>{
        const buffers=decoded.map(r=>r.deref()).filter(Boolean);
        const retained=components.map(r=>r.deref()).filter(Boolean);
        return {decoded:decoded.length,liveDecoded:buffers.length,
          sourceBytes:buffers.reduce((n,b)=>n+4*b.length*b.numberOfChannels,0),
          liveStemArrays:retained.length,observedStemBytes:retained.reduce((n,v)=>n+v.byteLength,0)};
      };
      const audit=window.audit={started:0,ended:0,late:0,trimmed:0,peakActive:0,minLeadMs:null};
      const proto=AudioBufferSourceNode.prototype, start=proto.start;
      proto.start=function(at,offset=0,...args){
        const lead=(at-this.context.currentTime)*1000;
        audit.minLeadMs=Math.min(audit.minLeadMs??Infinity,lead);
        audit.started++;
        if(lead<=0)audit.late++;
        if(offset>0)audit.trimmed++;
        audit.peakActive=Math.max(audit.peakActive,audit.started-audit.ended);
        this.addEventListener('ended',()=>audit.ended++,{once:true});
        return start.call(this,at,offset,...args);
      };
      // Numeric stereo test signals at 48 kHz, encoded as ordinary local WAVs.
      window.drop=(side,seconds,...names)=>{
        const tx=new DataTransfer();
        for(const [i,name] of names.entries()){
          const n=48000*seconds, bytes=new ArrayBuffer(44+n*4), wave=new DataView(bytes);
          const text=(at,s)=>[...s].forEach((c,j)=>wave.setUint8(at+j,c.charCodeAt(0)));
          const u16=(n,v)=>wave.setUint16(n,v,true),u32=(n,v)=>wave.setUint32(n,v,true);
          text(0,'RIFF');u32(4,36+4*n);text(8,'WAVEfmt ');u32(16,16);u16(20,1);
          u16(22,2);u32(24,48000);u32(28,192000);u16(32,4);u16(34,16);
          text(36,'data');u32(40,n*4);
          for(let j=0;j<n;j++){
            const phase=j*2*Math.PI/48000;
            const amplitude=j%24000<1200?8800:3000;
            wave.setInt16(44+j*4,Math.sin(phase*(431+17*i))*amplitude,true);
            wave.setInt16(46+j*4,Math.sin(phase*(517+13*i))*amplitude,true);
          }
          tx.items.add(new File([bytes],name+'.wav',{type:'audio/wav'}));
        }
        document.dispatchEvent(new DragEvent('drop',{dataTransfer:tx,bubbles:true,cancelable:true,
          clientX:innerWidth*(side ? .75 : .25)}));
      };
    }""")
    p.set_content(player.decode())
    wait("""()=>window.mleko && !mleko.busy && document.body.classList.contains('withHardware') &&
        [0,1].every(i=>mleko.deck(i)?.separated)""", timeout=60000)
    js("""()=>{
      const split=mleko.engine.splitDeck;
      window.t=mleko.transport;
      window.names=()=>[0,1].map(i=>mleko.deck(i)?.name);
      window.inFlightHook=null;
      window.jobs={begun:0,finished:0};
      mleko.engine.splitDeck=async function(i,buffer,progress,...rest){
        jobs.begun++;
        const result=await split.call(this,i,buffer,n=>{
          const keep=progress(n);
          if(inFlightHook && n>0 && n<.9){
            const action=inFlightHook;
            inFlightHook=null;
            setTimeout(action,0);
          }
          return keep;
        },...rest);
        if(result){jobs.finished++; traceComponents(result.parts);}
        return result;
      };
    }""")

    def idle():
        wait('''()=>!mleko.busy&&!mleko.audition&&!mleko.auditionPlan&&!t.stats.queued &&
            !t.state(0).playing&&!t.state(1).playing&&audit.started===audit.ended''')

    def inventory(tag, seconds=None):
        idle()
        for _ in range(2):
            p.wait_for_timeout(55)
            cdp.send('HeapProfiler.collectGarbage')
        row = js('''()=>({...inventory(), names:names(), memory:mleko.memory??null,
            imports:mleko.imports??null, jobs, queued:t.stats.queued})''')
        # Instrumentation for splitDeck begins after the two bundled tracks.
        # Zero would wrongly imply their layers used no memory.
        if tag=='bundled':
            row.update(observedStemBytes=None,liveStemArrays=None)
        row.update(tag=tag, heap=cdp.send('Runtime.getHeapUsage'))
        report['snapshots'].append(row)
        if not baseline:
            assert row['liveDecoded']==2, row
            assert row['memory']['sourceBytes']==row['sourceBytes'], row
            assert not any(j['active'] or j['queued'] for j in row['imports']), row
        if seconds:
            expected=2*seconds*48000*2*4
            if not baseline:
                assert row['sourceBytes']==expected, row
                if seconds==60:
                    # Long tracks keep 28 tiles of three stereo planes and one
                    # float64 restart index entry for every 11 hops per deck.
                    tile=11*1024
                    index=((seconds*48000+tile-1)//tile)*8
                    per_deck=28*tile*3*2*4+index
                    assert all(d['stemBytes']==per_deck for d in row['memory']['decks']), row
                    assert row['memory']['stemBytes']==2*per_deck<3*expected, row
                    assert row['observedStemBytes']==row['liveStemArrays']==0, row
                else:
                    assert row['memory']['stemBytes']==3*expected, row
                    assert row['observedStemBytes']==3*expected, row
        return row

    def replace(seconds,tag):
        js('([s,tag])=>drop(0,s,tag+"A",tag+"B")',[seconds,tag])
        wait('()=>!mleko.busy', timeout=45000)
        assert js('names()') == [tag+'A', tag+'B']
        assert js('[0,1].every(i=>mleko.deck(i).separated)')
        inventory(tag,seconds)

    def audition(escape):
        p.click('#edit')
        p.click('[data-rehearsal=audition] button')
        wait('()=>mleko.audition?.timeA>.24 && mleko.audition?.timeB>.1')
        report['auditions'].append(js('mleko.audition.stats'))
        if escape:
            p.keyboard.press('Escape')
        else:
            p.click('#ce-close')
        idle()
        assert js('mleko.source')==score

    inventory('bundled')
    replace(4,'first')
    audition(True)
    replace(60,'one minute')
    audition(False)
    replace(4,'shorter')
    for n in range(3):
        audition(n%2==0)
    inventory('after repeated audition',4)

    # Wait for an actual stem split, supersede it twice, and verify that the
    # other deck stays in flight. No GC is forced during playback.
    js('()=>t.play(1)')
    wait('()=>t.state(1).time>.1')
    js("""()=>{
      inFlightHook=()=>{drop(0,3,'superseded');drop(0,4,'newest');};
      drop(0,10,'interrupted');
    }""")
    wait("()=>!inFlightHook&&!mleko.busy&&mleko.deck(0).name==='newest'")
    assert js('names()')==['newest','shorterB']
    assert js('t.state(1).playing && !t.state(0).playing')
    js('t.pause()')
    accepted=inventory('superseded',4)
    if not baseline:
        assert accepted['imports'][0]['superseded']>=2, accepted
    replace(4,'repeat')
    audition(False)
    inventory('after replacement',4)

    # Load an unseparated pair. A stem draft now requires asynchronous
    # preparation on both decks. Close *inside* that preparation window.
    p.click('#edit')
    p.fill('#ce-code',plain)
    p.click('#ce-apply')
    js("drop(0,8,'dryA','dryB')")
    wait('()=>!mleko.busy')
    assert js('names()')==['dryA','dryB']
    assert js('[0,1].every(i=>!mleko.deck(i).separated)')
    p.click('#edit')
    p.fill('#ce-code',score)
    js("""()=>{
      window.closedWhileBusy=false;
      window.beforeClose=audit.started;
      inFlightHook=()=>{
        closedWhileBusy=mleko.busy;
        document.getElementById('ce-close').click();
      };
    }""")
    p.click('[data-rehearsal=audition] button')
    wait('()=>!studio.open && !inFlightHook')
    idle()
    last=inventory('cancelled preparation')
    report['closeDuringPreparation']=js("""()=>({closedWhileBusy,startsSinceClose:audit.started-beforeClose,
       separated:[0,1].map(i=>mleko.deck(i).separated),liveScore:mleko.plan.title})""")
    assert js('mleko.source')==plain
    assert report['closeDuringPreparation']['closedWhileBusy']
    assert not report['closeDuringPreparation']['startsSinceClose']
    if not baseline:
        assert not any(report['closeDuringPreparation']['separated'])
        assert last['observedStemBytes']==0
    # Repeat the same draft, this time letting it finish. Preview-only
    # layers must supply the audition, then disappear without being applied.
    p.click('#edit')
    p.click('#ce-recover')
    p.click('[data-rehearsal=audition] button')
    wait('()=>mleko.audition?.timeA>.24 && mleko.audition?.timeB>.1')
    report['auditions'].append(js('mleko.audition.stats'))
    report['temporaryLayers']=js('''()=>({memory:mleko.memory??null,
      maxLevel:Math.max(...mleko.audition.stems.levels),
      liveDeckSplits:[0,1].map(i=>mleko.deck(i).separated)})''')
    assert report['temporaryLayers']['maxLevel']>0
    p.click('#ce-close')
    after=inventory('completed preview closed')
    assert js('mleko.source')==plain
    if not baseline:
        assert not any(report['temporaryLayers']['liveDeckSplits'])
        assert report['temporaryLayers']['memory']['stemBytes']==8*2*48000*2*4*3
        assert after['observedStemBytes']==after['memory']['stemBytes']==0
    report.update(audio=js('audit'), live=js('t.stats'), seconds=round(time.monotonic()-start,3))

out = root/'evidence'/('conductor-churn-baseline.json' if baseline else 'conductor-churn.json')
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
print(out,report['seconds'],report['audio'],report['closeDuringPreparation'])
assert not report['requests'] and not report['errors'], report
assert report['audio']['started']==report['audio']['ended']>0
if not baseline:
    assert not report['audio']['late'] and not report['audio']['trimmed']
    assert not report['live']['misses'] and all(not row['misses'] for row in report['auditions'])
