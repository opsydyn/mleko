"""End-to-end checks of the self-contained instrument, with browser audio muted."""
from base64 import b64encode
from io import BytesIO
from pathlib import Path
import json, shutil, wave
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
evidence.mkdir(exist_ok=True)
source=(root/'Harmony.mleko').read_text()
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
    p.set_content((root/'dist/Carbon-Harmony.html').read_text())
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
    shot('Harmony')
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
        if w in (320,390,701,940):
            if w==390:shot('HarmonyPhone')
            click('#keyDetails')
            assert js('tonality.scrollWidth<=tonality.clientWidth+1')
            if w==390:shot('HarmonyPhoneKeys')
            click('#toneEdit')
            assert p.is_visible('#ce-harmony')
            assert js('studio.scrollWidth<=studio.clientWidth+1')
            assert js("document.querySelector('.ce-tabs').scrollWidth<=document.querySelector('.ce-tabs').clientWidth+1"),w
            if w==390:shot('HarmonyPhoneEditor')
            click('#ce-close')
    initial=js('sample().harmony')
    assert initial['status']=='fifth' and initial['a']['key']==12 and initial['b']['key']==18,initial
    assert initial['outputA']==12 and initial['outputB']==17 and initial['shift']==-1
    assert js('preview().pairs[0].kind==="drop" && mleko.deck(1).keys.length>2')
    click('#keyDetails')
    shot('HarmonyKeys')
    assert 'Fifth' in p.inner_text('#toneResult')
    assert 'confidence' in p.inner_text('#toneTracks')
    p.locator('.toneStrip').first.locator('button').last.click()
    assert 'F minor' in p.locator('.toneReadout').first.inner_text()
    assert js('s(0).time===0 && s(1).time===0')
    click('#toneEdit')
    shot('HarmonyEditor')
    p.select_option('#ce-harmony-mode','exact')
    edit_number('#ce-harmony-limit',4)
    edit_number('#ce-harmony-confidence',.65)
    edit_number('#ce-harmony-change',2)
    def marker(index,beat,value):
        p.select_option('#ce-key-deck',str(index))
        p.fill('#ce-key-beat',str(beat))
        p.select_option('#ce-key-value',value)
        click('#ce-key-add')
    marker(0,0,'C_major')
    marker(1,0,'D_major')
    marker(1,8,'none')
    marker(1,16,'auto')
    marker(0,20,'Eb_minor')
    click('#ce-key-4-remove')
    edited=p.input_value('#ce-code')
    assert 'mode: exact, limit: 4st, confidence: 0.65, change: 2beat' in edited,edited
    assert 'key(dusk, at: 8beat, value: none)' in edited and 'Eb_minor' not in edited,edited
    assert js('mleko.source')==source
    p.fill('#ce-code',edited.replace('limit: 4st','limit: 7st'))
    p.wait_for_selector('#ce-apply:disabled',state='attached')
    assert p.is_disabled('#ce-apply') and js('mleko.source')==source
    click('#ce-undo')
    assert p.input_value('#ce-code')==edited
    p.fill('#ce-code',edited.replace('limit: 4st','limit: 3st'))
    assert p.input_value('#ce-harmony-limit')=='3'
    edit_number('#ce-harmony-limit',4)
    with p.expect_download() as save:click('#ce-save')
    assert save.value.suggested_filename=='Carbon-Harmony.mleko'
    assert save.value.path().read_text()==edited
    click('#ce-apply')
    assert js('sample().harmony.shiftB===-2 && sample().harmony.a.manual && sample().harmony.status==="exact"')
    click('#deck1 .sync')
    assert js('sample().harmony.shiftA===2 && sample().harmony.shiftB===0')
    click('#deck0 .sync')
    assert js('mleko.source')==edited
    js('t.seek(1,mleko.deck(1).grid.secondsAt(10))')
    assert js('sample().harmony.status==="unknown" && sample().harmony.shift===0'),js('sample().harmony')
    js('t.seek(1,mleko.deck(1).grid.secondsAt(22))')
    assert js('!sample().harmony.b.manual')
    js('t.seek(1,0)')
    def score(name,text):
        drop(100,[(name+'.mleko',text.encode(),'text/plain')])
        wait("v=>studio.open && document.getElementById('ce-code').value===v",arg=text)
        click('#ce-apply')
    score('Phrase',(root/'Phrase.mleko').read_text())
    assert not p.is_visible('#keyLock') and js('!sample().harmony')
    click('#edit')
    click('[data-view=harmony]')
    click('#ce-harmony-enabled')
    click('#ce-apply')
    assert js('mleko.plan.harmony.enabled')
    score('Harmony',source)
    p.keyboard.press('k')
    assert js('!mleko.plan.harmony.enabled && sample().harmony.status==="off"')
    click('#keyLock')
    assert js('mleko.source')==source
    click('#beatLock')
    assert p.is_disabled('#keyLock') and js('sample().harmony.status==="off"')
    click('#beatLock')
    wait("()=>!document.getElementById('notice').textContent")
    click('#together')
    wait('()=>s(0).time>.2')
    check_phase()
    shot('HarmonyLive')
    assert js('row().harmony.shiftB===-1 && row().harmony.shiftA===0')
    click('#keyLock')
    assert js('row().harmony.status==="off" && row().harmony.shift===0')
    check_phase()
    click('#keyLock')
    click('#deck1 .play')
    assert js('row().harmony.status==="solo" && row().harmony.shift===0')
    click('#deck1 .play')
    check_phase()
    click('#together')
    drop(1200,[('Silence.wav',quiet.getvalue(),'audio/wav')])
    wait('()=>!mleko.busy && mleko.deck(1).name==="Silence"')
    assert js('sample().harmony.status==="unknown" && sample().harmony.shift===0')
    drop(100,[('Ride.mp3',(root/'assets/last-ride.mp3').read_bytes(),'audio/mpeg'),
              ('Current.mp3',(root/'assets/loop.mp3').read_bytes(),'audio/mpeg')])
    wait('()=>!mleko.busy && mleko.deck(0).name==="Ride" && mleko.deck(1).name==="Current"')
    reverse=js('sample().harmony')
    # Tritone apart, either fifth costs one semitone. Break the tie downward.
    assert reverse['status']=='fifth' and reverse['shiftB']==-1 and reverse['outputB']==23 and reverse['shiftA']==0,reverse
    stats=js('t.stats')
    assert stats['misses']==0 and js('starts.length>0 && starts.every(s=>s.rate===1 && s.sr===48000)'),stats
    assert not requests and not errors,(requests,errors)
    report=dict(browser=browser.version,requests=requests,errors=errors,sizes=sizes,initial=initial,reverse=reverse,
        fixedSpeedTiles=js('starts.length'),stats=stats)
    (evidence/'harmony-player.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report))
