"""End-to-end checks of the self-contained instrument, with browser audio muted."""
from base64 import b64encode
from io import BytesIO
from pathlib import Path
import json, shutil, wave
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
evidence.mkdir(exist_ok=True)
source=(root/'Phrase.mleko').read_text()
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
    p.set_content((root/'dist/Carbon-Phrase.html').read_text())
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
    js("""()=>{
      window.t=mleko.transport;
      window.row=()=>t.rowAt();
      window.preview=()=>t.forecast()?.route;
      window.route=()=>row().phrase?.route;
    }""")
    def edit_number(selector,num):
        e=p.locator(selector)
        e.fill(str(num))
        e.press('Enter')
    def check_pair(pair,a,b):
        assert pair['kind']=='drop' and pair['leader']==a and pair['follower']==b,pair
    def check_phase():
        r=js("""()=>{
            const f=sample(),delta=f.b.beat-f.a.beat;
            return {phase:Math.abs(delta-Math.round(delta)),tempo:Math.abs(f.bpmA-f.bpmB),reason:row().reason};
        }""")
        assert r['phase']<1e-6 and r['tempo']<1e-6 and r['reason']=='locked',r
    initial=js('preview()')
    check_pair(initial['pairs'][0],31,44)
    assert initial['edits'][0]['by']==12 and js('mleko.plan.phrase.cues.length===0')
    shot('Phrase')
    for w,h in [(320,750),(375,790),(390,844),(550,800),(700,800),(701,730),
                (812,650),(940,750),(941,700),(1024,720),(1151,750),(1440,900)]:
        p.set_viewport_size(dict(width=w,height=h))
        p.wait_for_timeout(85)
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
            const r=e.getBoundingClientRect(),b=e.closest('.deck,#master,#top,#stage,main').getBoundingClientRect();
            if(r.left<b.left-1||r.right>b.right+1||r.width<1||r.height<1)outside.push(e.className||e.id);
          }
          const link=rect('#locks');
          for(const el of ['#intro','#clock']){
            const r=rect(el);
            if(r.left<link.right && r.right>link.left && r.top<link.bottom && r.bottom>link.top)outside.push(el);
          }
          return {w:innerWidth,h:innerHeight,scroll:document.body.scrollWidth,outside};
        }""")
        assert not size['outside'] and size['w']==size['scroll'],size
        sizes.append(size)
        if w in [320,390,701]:
            if w==390:shot('PhrasePhone')
            click('#phraseBar')
            assert js('alignment.scrollWidth<=alignment.clientWidth+1')
            click('#editMatches')
            assert js("!document.getElementById('ce-phrases').hidden")
            assert js('studio.scrollWidth<=studio.clientWidth+1')
            if w==390:shot('PhrasePhoneEditor')
            click('#ce-close')
    click('#phraseBar')
    shot('PhraseMap')
    assert '92%' in p.inner_text('#mapPairs')
    click('#editMatches')
    shot('PhraseEditor')
    edit_number('#ce-phrase-length',8)
    edit_number('#ce-phrase-search',24)
    edit_number('#ce-phrase-confidence',.72)
    edit_number('#ce-pair-drop',.95)
    p.select_option('#ce-cue-deck','1')
    p.select_option('#ce-cue-kind','buildup')
    p.fill('#ce-cue-beat','14')
    click('#ce-cue-add')
    edited=p.input_value('#ce-code')
    assert 'cue(dusk.buildup, at: 14beat)' in edited and 'pair(drop, weight: 0.95)' in edited,edited
    assert 'length: 8beat, search: 24beat, confidence: 0.72' in edited
    p.fill('#ce-code',edited.replace('confidence: 0.72','confidence: 0.1'))
    p.wait_for_selector('#ce-apply:disabled',state='attached')
    assert p.is_disabled('#ce-apply') and js('mleko.source')==source
    click('#ce-undo')
    assert p.input_value('#ce-code')==edited
    with p.expect_download() as save:click('#ce-save')
    assert save.value.path().read_text()==edited
    click('#ce-apply')
    assert js('preview().pairs.map(p=>p.kind)')==['buildup','drop'],js('preview()')
    click('#phraseBar')
    assert p.locator('.pairLine').count()==2
    click('#mapClose')
    drop(100,[('Carbon-Phrase.mleko',source.encode(),'text/plain')])
    wait("v=>studio.open && document.getElementById('ce-code').value===v",arg=source)
    click('#ce-apply')
    click('#phraseLock')
    assert js('!mleko.plan.phrase.enabled && mleko.plan.lock.enabled && !preview()')
    p.keyboard.press('p')
    assert js('preview()')==initial
    click('#beatLock')
    assert p.is_disabled('#phraseLock') and js('!preview()')
    click('#beatLock')
    click('#deck1 .sync')
    reverse=js('preview()')
    check_pair(reverse['pairs'][0],44,31)
    assert reverse['edits'][0]['by']<0
    click('#deck0 .sync')
    assert js('mleko.source')==source
    click('#together')
    wait('()=>s(0).time>.2')
    check_phase()
    js("""()=>{
      window.log=[];
      window.timer=setInterval(()=>{
        const r=row(),f=sample(r);
        log.push({timeA:r.timeA,timeB:r.timeB,a:f.a.beat,b:f.b.beat,sectionA:f.a.section,
          sectionB:f.b.section,shift:r.shift,reason:r.reason});
      },25);
    }""")
    shot('PhraseLive')
    wait('()=>row().shift>12.9',timeout=14000)
    check_phase()
    wait('()=>sample().a.beat>32',timeout=14000)
    readings=js('clearInterval(timer);log')
    assert all(r['reason']=='locked' for r in readings)
    assert {round(r['shift']) for r in readings}=={1,13}
    assert all(a['timeA']<=b['timeA'] for a,b in zip(readings,readings[1:]))
    error=max(abs(r['b']-r['a']-r['shift']) for r in readings)
    assert error<1e-6
    together=[r for r in readings if r['sectionA']==r['sectionB']=='drop']
    assert together and 31<=together[0]['a']<32,together[:1]
    click('#together')
    js('t.seek(0,0);t.seek(1,0)')
    click('#phraseBar')
    click('.pairLine button')
    cue=js('sample()')
    assert abs(cue['a']['beat']-27)<1e-6 and abs(cue['b']['beat']-40)<1e-6
    click('#together')
    check_phase()
    click('#phraseLock')
    assert js('!row().phrase && s(0).playing && s(1).playing')
    click('#phraseLock')
    check_phase()
    click('#deck1 .play')
    assert js('row().reason==="armed" && !row().phrase')
    click('#deck1 .play')
    check_phase()
    click('#together')
    drop(1200,[('Silence.wav',quiet.getvalue(),'audio/wav')])
    wait('()=>!mleko.busy && mleko.deck(1).name==="Silence"')
    assert js('row().reason==="pulse" && !preview()')
    drop(100,[('Ride.mp3',(root/'assets/last-ride.mp3').read_bytes(),'audio/mpeg'),
              ('Current.mp3',(root/'assets/loop.mp3').read_bytes(),'audio/mpeg')])
    wait('()=>!mleko.busy && mleko.deck(0).name==="Ride" && mleko.deck(1).name==="Current"')
    check_pair(js('preview().pairs[0]'),44,31)
    stats=js('t.stats')
    assert stats['misses']==0 and js('starts.length>150 && starts.every(s=>s.rate===1 && s.sr===48000)'),stats
    assert not requests and not errors,(requests,errors)
    report=dict(browser=browser.version,requests=requests,errors=errors,sizes=sizes,forward=initial,reverse=reverse,
        samples=len(readings),phaseError=error,firstDrop=together[0],cue=[cue['a']['beat'],cue['b']['beat']],
        fixedSpeedTiles=js('starts.length'),stats=stats)
    (evidence/'phrase-player.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report))
