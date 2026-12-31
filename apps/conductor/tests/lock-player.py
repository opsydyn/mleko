"""End-to-end checks of the self-contained instrument, with browser audio muted."""
from base64 import b64encode
from io import BytesIO
from pathlib import Path
import json, shutil, wave
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
evidence.mkdir(exist_ok=True)
source=(root/'Lock.mleko').read_text()
quiet=BytesIO()
with wave.open(quiet,'wb') as q:
    q.setparams((1,2,16000,0,'NONE','NONE'))
    q.writeframes(bytes(30*16000*2))
errors=[]; requests=[]; sizes=[]
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),args=['--mute-audio']
) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1440,height=900))
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda r:requests.append(r.url[:100]) if not r.url.startswith('blob:') else None)
    p.set_default_timeout(10000)
    js=p.evaluate; wait=p.wait_for_function; click=p.click
    p.set_content((root/'dist/Carbon-Lock.html').read_text())
    wait('()=>window.mleko && !mleko.busy && mleko.deck(0) && mleko.deck(1)')
    js("""()=>{
      const {transport}=mleko;
      window.s=i=>transport.state(i);
      window.sample=mleko.snapshot;
      window.starts=[];
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(at,off,...rest) {
         starts.push({at,off,rate:this.playbackRate.value,sr:this.buffer.sampleRate,len:this.buffer.length});
         return start.call(this,at,off,...rest);
      };
    }""")
    assert js('mleko.source')==source
    handoff=js('mleko.frameAt(17,17)')
    assert handoff['b']['section']=='breakdown' and handoff['mix']<.21
    assert js('!s(0).playing && !s(1).playing && mleko.engine.current===mleko.plan')
    def shot(name):
        p.mouse.move(1,1)
        p.wait_for_timeout(190)
        p.screenshot(path=str(evidence/(name+'.png')),full_page=True)
    def slide(selector,value):
        p.locator(selector).evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input'))}",value)
    def drop(x,items):
        js("""([x,items])=>{
          const dt = new DataTransfer();
          for (const [name,data,type] of items)
            dt.items.add(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],name,{type}));
          for (const event of ['dragenter','dragover','drop'])
            document.dispatchEvent(new DragEvent(event,{bubbles:true,cancelable:true,clientX:x,dataTransfer:dt}));
        }""",[x,[[name,b64encode(data).decode(),kind] for name,data,kind in items]])
    shot('Lock')
    js("""()=>{
        window.t=mleko.transport;
        window.row=()=>t.rowAt();
        window.measure=()=>{
          const r=row(),f=sample(r),i=mleko.plan.master;
          const diff=(i?f.a.beat-f.b.beat:f.b.beat-f.a.beat)-(mleko.plan.lock?.offset||0);
          return {phase:Math.abs(diff-Math.round(diff)),bpm:Math.abs(f.bpmA-f.bpmB),speed:r.pace,
                  reason:r.reason,timeA:r.timeA,timeB:r.timeB,heard:f.bpmA};
        };
    }""")
    def locked():
        check=js('measure()')
        assert check['reason']=='locked' and check['phase']<1e-7 and check['bpm']<1e-6,check
    assert js('row().reason==="armed" && mleko.plan.lock.enabled')
    for w,h in [(320,750),(375,790),(390,844),(550,800),(700,800),(701,730),
                (812,650),(940,750),(941,700),(1024,720),(1151,750),(1440,900)]:
        p.set_viewport_size(dict(width=w,height=h))
        p.wait_for_timeout(60)
        size=js("""()=>{
          const rect=s=>document.querySelector(s).getBoundingClientRect();
          const outside=[];
          // These scores have no stem routes. Check the dormant controls separately.
          const dormant=document.querySelectorAll('#stemToggle,.stemRack button');
          if(dormant.length!==33||[...dormant].some(e=>!e.closest('[hidden]')||e.getClientRects().length))
            throw Error('Expected the stem toggle and both complete racks to be hidden');
          for(const e of document.querySelectorAll('main button,#top button,.strip,.track,#mix')){
            if(e.matches('#stemToggle,.stemRack button'))continue;
            if(e.hidden)continue;
            const r=e.getBoundingClientRect(),b=e.closest('.deck,#master,#top,#stage').getBoundingClientRect();
            if(r.left<b.left-1||r.right>b.right+1||r.width<1||r.height<1)outside.push(e.className||e.id);
          }
          const link=rect('#beatLock');
          for(const el of ['#intro','#clock']){
            const r=rect(el);
            if(r.left<link.right && r.right>link.left && r.top<link.bottom && r.bottom>link.top)outside.push(el);
          }
          return {w:innerWidth,h:innerHeight,scroll:document.body.scrollWidth,outside};
        }""")
        assert not size['outside'] and size['w']==size['scroll'],size
        sizes.append(size)
        if w==390: shot('LockPhone')
    click('#together')
    wait('()=>row().timeA>.18')
    locked()
    js("""()=>{
      window.readings=[];
      window.tally=setInterval(()=>readings.push(measure()),35);
    }""")
    wait('()=>row().timeA>2.2')
    shot('LockLive')
    wait('()=>row().timeA>8')
    checks=js('clearInterval(tally);readings')
    speeds=[r['speed'] for r in checks]
    assert max(speeds)>1.037 and min(speeds)<.983,(len(checks),min(speeds),max(speeds))
    assert all(r['reason']=='locked' for r in checks)
    phase=max(r['phase'] for r in checks)
    bpm=max(r['bpm'] for r in checks)
    assert phase<1e-7 and bpm<1e-6
    assert js('!document.querySelector("#phaseRail").hidden')
    assert js('starts.length>75 && starts[0].at===starts[1].at')
    assert js('sample().wetA+sample().wetB>0')
    click('#deck1 .faster')
    assert js('s(0).speed===1.01')
    locked()
    click('#deck0 .speed')
    slide('#mix',0)
    assert js('sample().gainB===0 && sample().wetB===0')
    click('#deck1 .sync')
    assert js('mleko.plan.master===1 && mleko.plan.lock.follower===0 && sample().mix===0')
    assert 'lock(dawn, to: dusk' in js('mleko.source')
    locked()
    slide('#mix',1000)
    assert js('sample().gainA===0 && sample().wetA===0')
    click('#auto')
    click('#deck0 .play')
    held=js('s(0).time')
    p.wait_for_timeout(200)
    assert js('s(0).time')==held and js('row().reason==="armed" && sample().duckB===0')
    click('#deck0 .play')
    locked()
    slide('#deck0 .seek',16)
    slide('#deck1 .seek',4)
    locked()
    assert js('s(0).time>15 && s(1).time<6')
    click('#beatLock')
    assert js('row().reason==="free" && !mleko.plan.lock.enabled')
    click('#deck0 .slower')
    assert js('s(0).rate===.99 && s(1).rate===1')
    click('#deck0 .speed')
    p.keyboard.press('l')
    locked()
    click('#deck0 .sync')
    assert js('mleko.source')==source
    click('#edit')
    shot('LockEditor')
    click('[data-view=routing]')
    shot('LockRouting')
    for k,value in [('ce-lock-offset','0.25'),('ce-pace-1-speed','1.08')]:
        field=p.locator('#'+k)
        field.fill(value)
        field.press('Enter')
    updated=source.replace('offset: 0beat','offset: 0.25beat').replace('speed: 1.04','speed: 1.08')
    assert p.input_value('#ce-code')==updated,p.input_value('#ce-code')
    p.fill('#ce-code',updated.replace('pitch: preserve','pitch: wrong'))
    assert p.is_disabled('#ce-apply') and js('mleko.source')==source
    click('#ce-undo')
    assert p.input_value('#ce-code')==updated
    with p.expect_download() as saving:click('#ce-save')
    assert saving.value.path().read_text()==updated
    click('#ce-apply')
    assert js('mleko.plan.lock.offset===.25 && mleko.plan.pace[1].speed===1.08')
    locked()
    click('#deck1 .loop')
    slide('#deck1 .seek',js('s(1).duration-.4'))
    wait('()=>s(1).time<2')
    locked()
    click('#deck1 .loop')
    slide('#deck1 .seek',js('s(1).duration-.4'))
    wait('()=>!s(1).playing')
    assert js('s(0).playing && row().reason==="armed"')
    click('#together')
    locked()
    slide('#deck0 .seek',1)
    drop(1090,[('Quiet.wav',quiet.getvalue(),'audio/wav')])
    wait('()=>!mleko.busy && mleko.deck(1).name==="Quiet"')
    assert js('s(0).playing && s(1).time===0 && !s(1).playing')
    click('#together')
    assert js('row().reason==="pulse" && !mleko.deck(1).grid.reliable')
    override=source
    drop(500,[('Override.mleko',override.encode(),'text/plain')])
    wait("v=>studio.open && document.getElementById('ce-code').value===v",arg=override)
    click('[data-view=routing]')
    for field,value in [('tempo','128'),('origin','0')]:
        entry=p.locator('#ce-grid-1-'+field)
        entry.fill(value)
        entry.press('Enter')
    assert 'tempo: 128bpm, origin: 0ms' in p.input_value('#ce-code')
    click('#ce-apply')
    locked()
    assert js('mleko.deck(1).grid.pinned')
    click('#together')
    assert js('!s(0).playing && !s(1).playing')
    drop(100,[('First.mp3',(root/'assets/last-ride.mp3').read_bytes(),'audio/mpeg'),
              ('Second.mp3',(root/'assets/loop.mp3').read_bytes(),'audio/mpeg')])
    wait('()=>!mleko.busy && mleko.deck(0).name==="First" && mleko.deck(1).name==="Second"')
    click('#edit')
    p.set_input_files('#ce-file',str(root/'Carbon.mleko'))
    wait("v=>document.getElementById('ce-code').value===v",arg=(root/'Carbon.mleko').read_text())
    click('#ce-apply')
    assert js('row().reason==="free" && !mleko.plan.lock')
    click('#beatLock')
    click('#together')
    locked()
    click('#together')
    stats=js('t.stats')
    assert stats['misses']==0,stats
    assert js('starts.every(s=>s.rate===1 && s.sr===48000 && s.len===7680)')
    assert not requests and not errors,(requests,errors)
    report=dict(browser=browser.version,requests=requests,errors=errors,sizes=sizes,
        clockSamples=len(checks),range=[min(speeds),max(speeds)],maxPhaseError=phase,maxBpmError=bpm,
        fixedSpeedTiles=js('starts.length'),stats=stats)
    (evidence/'lock-player.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report))
