"""End-to-end checks of the self-contained instrument, with browser audio muted."""
from base64 import b64encode
from io import BytesIO
from pathlib import Path
import json, shutil, wave, sys
timbre='--timbre' in sys.argv
variant='Timbre' if timbre else 'Handoff'
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
evidence.mkdir(exist_ok=True)
source=(root/(variant+'.mleko')).read_text()
quiet=BytesIO()
with wave.open(quiet,'wb') as q:
    q.setparams((1,2,16000,0,'NONE','NONE'))
    q.writeframes(bytes(30*16000*2))
errors=[]; requests=[]; sizes=[]
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),args=['--mute-audio']
) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1440,height=900))
    p.on('pageerror',lambda e:errors.append(str(e.stack or e)))
    p.on('request',lambda r:requests.append(r.url[:100]) if not r.url.startswith('blob:') else None)
    p.set_default_timeout(10000)
    js=p.evaluate; wait=p.wait_for_function; click=p.click
    p.set_content((root/('dist/Carbon-'+variant+'.html')).read_text())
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
    assert js('!s(0).playing && !s(1).playing && mleko.engine.current===mleko.plan')
    def shot(name):
        p.mouse.move(1,1)
        p.wait_for_timeout(190)
        p.screenshot(path=str(evidence/(name.replace('Handoff',variant)+'.png')),full_page=True)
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
    shot('Handoff')
    for w,h in [(320,750),(375,790),(390,844),(550,800),(700,800),(701,730),
                (812,650),(821,700),(835,750),(855,720),(900,700),(940,750),(941,700),(1024,720),(1051,760),(1151,750),(1371,800),(1440,900)]:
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
            if w==390:shot('HandoffPhone')
            click('#phraseBar')
            assert js('alignment.scrollWidth<=alignment.clientWidth+1')
            if w==390:shot('HandoffPhoneMap')
            click('#editMatches')
            assert p.is_visible('#ce-handoff')
            assert js('studio.scrollWidth<=studio.clientWidth+1')
            assert js("document.querySelector('.ce-tabs').scrollWidth<=document.querySelector('.ce-tabs').clientWidth+1"),w
            if timbre:
                click('[data-view=timbre]')
                assert p.is_visible('#ce-timbre-settings')
                assert js('studio.scrollWidth<=studio.clientWidth+1')
            if w==390:shot('HandoffPhoneEditor')
            click('#ce-close')
    js('window.h=()=>sample().handoff')
    initial=js('h()')
    check_pair(initial['pair'],31,44)
    assert initial['phase']=='waiting' and initial['leader']==0
    assert len(initial['options'])>=2
    click('#phraseBar')
    shot('HandoffMap')
    assert p.locator('.pairLine').count()>=2
    click('#editMatches')
    if timbre:
        click('[data-view=timbre]')
        shot('TimbreEditor')
        edit_number('#ce-timbre-formants',.43)
        bass=p.locator('#ce-timbre-bass-range')
        bass.press('ArrowLeft')
        assert bass.input_value()=='0.899'
        for _ in range(9):
            bass.press('ArrowLeft')
        edited=p.input_value('#ce-code')
        assert 'formants: 0.43, bass: 0.89,' in edited
        p.fill('#ce-code',edited.replace('transients: 0.8','transients: 1.1'))
        p.wait_for_selector('#ce-apply:disabled',state='attached')
        assert p.is_disabled('#ce-apply') and js('mleko.source')==source
        p.fill('#ce-code',edited.replace('transients: 0.8','transients: 0.66'))
        assert p.input_value('#ce-timbre-transients')=='0.66'
        click('#ce-timbre-enabled')
        assert 'transients: 0.66, enabled: false' in p.input_value('#ce-code')
        click('[data-view=handoff]')
    else:shot('HandoffEditor')
    edit_number('#ce-handoff-duration',8)
    edit_number('#ce-handoff-anticipate',48)
    p.select_option('#ce-handoff-arrive','breakdown')
    p.select_option('#ce-handoff-resolve','matched_key')
    p.select_option('#ce-handoff-bass','blend')
    edit_number('#ce-handoff-merge',.7)
    edited=p.input_value('#ce-code')
    assert all(k in edited for k in ['duration: 8beat','anticipate: 48beat','arrive: breakdown',
                                      'resolve: matched_key','bass: blend','merge: 0.7'])
    assert js('mleko.source')==source
    p.fill('#ce-code',edited.replace('duration: 8beat','duration: 92beat'))
    p.wait_for_selector('#ce-apply:disabled',state='attached')
    assert p.is_disabled('#ce-apply') and js('mleko.source')==source
    click('#ce-undo')
    assert p.input_value('#ce-code')==edited
    p.fill('#ce-code',edited.replace('duration: 8beat','duration: 11beat'))
    assert p.input_value('#ce-handoff-duration')=='11'
    edit_number('#ce-handoff-duration',8)
    with p.expect_download() as save:click('#ce-save')
    assert save.value.suggested_filename=='Carbon-'+variant+'.mleko'
    assert save.value.path().read_text()==edited
    click('#ce-apply')
    assert js('mleko.plan.transition.duration===8 && mleko.plan.transition.resolve==="matched_key"')
    if timbre:assert js('!mleko.plan.timbre.enabled && mleko.plan.timbre.bass===.89 && mleko.plan.timbre.transients===.66')
    def score(name,text):
        drop(100,[(name+'.mleko',text.encode(),'text/plain')])
        wait("v=>studio.open && document.getElementById('ce-code').value===v",arg=text)
        click('#ce-apply')
    score('Harmony',(root/'Harmony.mleko').read_text())
    assert not p.is_visible('#handoffLock') and js('!h()')
    click('#edit')
    click('[data-view=handoff]')
    click('#ce-handoff-enabled')
    click('#ce-apply')
    assert js('mleko.plan.transition.enabled')
    score('Handoff',source)
    if timbre:
        click('#timbreEdit')
        assert p.is_visible('#ce-timbre-settings')
        click('#ce-close')
        p.keyboard.press('t')
        assert js('!mleko.plan.timbre.enabled') and p.get_attribute('#timbreLock','aria-pressed')=='false'
        click('#timbreLock')
        assert js('mleko.source')==source
    p.keyboard.press('h')
    assert js('!mleko.plan.transition.enabled && !h()')
    click('#handoffLock')
    assert js('mleko.source')==source
    for selector in ['#beatLock','#phraseLock','#keyLock']:
        click(selector)
        if timbre:assert p.is_disabled('#timbreLock')==(selector!='#phraseLock')
        assert p.is_disabled('#handoffLock') and js('!h()')
        click(selector)
    click('#deck1 .sync')
    assert js('mleko.plan.transition.from===1 && h().leader===1 && h().mix===1')
    click('#deck0 .sync')
    assert js('mleko.source')==source
    click('#phraseBar')
    p.locator('.pairLine button').nth(1).click()
    assert js('h().pair.follower===16 && h().progress<.001')
    js('t.restartPair()')
    wait("()=>!document.getElementById('notice').textContent")
    click('#phraseBar')
    p.locator('.pairLine button').first.click()
    assert js('h().pair.follower===44 && h().progress<.001')
    click('#together')
    wait('()=>h()?.progress>.11')
    check_phase()
    click('#together')
    parked=js('h().progress')
    assert .1<parked<.65 and not js('s(0).playing')
    p.wait_for_timeout(150)
    assert abs(js('h().progress')-parked)<.0001
    click('#together')
    assert abs(js('h().progress')-parked)<.10
    slide('#mix',120)
    assert js('Math.abs(sample().mix-.12)<.0001')
    click('#auto')
    wait('()=>h().progress>.4')
    assert js('Math.abs(sample().mix-h().mix)<.01')
    check_phase()
    if timbre:
        # A toggle can change gain on pre-rendered PCM without resubmitting
        # audio, rewinding the transition or changing the quantised pair.
        assert js("""()=>{
          const count=starts.length,initial=h(),button=document.getElementById('timbreLock');
          button.click();
          if(mleko.plan.timbre.enabled || h().progress<initial.progress || h().phase!=='mixing')return false;
          button.click();
          return starts.length===count && mleko.plan.timbre.enabled &&
            h().progress>=initial.progress && h().pair.follower===initial.pair.follower;
        }""")
    shot('HandoffLive')
    wait("()=>h().phase==='landed'")
    wait("()=>clockLabel.textContent.startsWith('Clock B')")
    assert js('h().leader===1 && h().mix===1 && h().shiftB===0')
    assert p.get_attribute('#deck1 .sync','aria-pressed')=='true'
    shot('HandoffArrival')
    click('#together')
    assert js('h().phase==="landed" && h().leader===1')
    click('#together')
    assert js('h().phase==="landed" && h().leader===1')
    click('#together')
    click('#deck0 .sync')
    assert js('h().phase==="waiting" && h().leader===0 && s(0).time===0')
    drop(1200,[('Silence.wav',quiet.getvalue(),'audio/wav')])
    wait('()=>!mleko.busy && mleko.deck(1).name==="Silence"')
    assert js('!h() && sample().harmony.status==="unknown"')
    drop(100,[('Current.mp3',(root/'assets/loop.mp3').read_bytes(),'audio/mpeg'),
              ('Ride.mp3',(root/'assets/last-ride.mp3').read_bytes(),'audio/mpeg')])
    wait('()=>!mleko.busy && mleko.deck(1).name==="Ride" && mleko.deck(0).name==="Current"')
    check_pair(js('h().pair'),31,44)
    stats=js('t.stats')
    assert stats['misses']==0 and js('starts.length>0 && starts.every(s=>s.rate===1 && s.sr===48000)'),stats
    assert not requests and not errors,(requests,errors)
    report=dict(browser=browser.version,requests=requests,errors=errors,sizes=sizes,initial=initial,pausedProgress=parked,
        fixedSpeedTiles=js('starts.length'),stats=stats)
    (evidence/(variant.lower()+'-player.json')).write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report))
