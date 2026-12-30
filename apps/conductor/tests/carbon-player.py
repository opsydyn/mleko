"""End-to-end checks of the self-contained instrument, with browser audio muted."""
from base64 import b64encode
from io import BytesIO
from pathlib import Path
import json, shutil, wave
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
evidence.mkdir(exist_ok=True)
source=(root/'Carbon.mleko').read_text()
quiet=BytesIO()
with wave.open(quiet,'wb') as q:
    q.setparams((1,2,16000,0,'NONE','NONE'))
    q.writeframes(bytes(6*16000*2))
errors=[]; requests=[]; sizes=[]
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),args=['--mute-audio']
) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1440,height=900))
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda r:requests.append(r.url[:100]) if not r.url.startswith('blob:') else None)
    p.set_default_timeout(10000)
    js=p.evaluate; wait=p.wait_for_function; click=p.click
    p.set_content((root/'dist/Carbon.html').read_text())
    wait('()=>window.mleko && !mleko.busy && mleko.deck(0) && mleko.deck(1)')
    js("""()=>{
      const {transport}=mleko;
      window.s=i=>transport.state(i);
      window.sample=mleko.snapshot;
      window.starts=[];
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(at,off,...rest) {
         starts.push({at,off,rate:this.playbackRate.value});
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
    shot('Carbon')
    for w,h in [(320,740),(375,790),(390,844),(410,830),(550,800),(700,795),(701,730),
                (810,625),(940,750),(941,700),(1024,720),(1151,768),(1280,800),(1440,900)]:
        p.set_viewport_size(dict(width=w,height=h))
        p.wait_for_timeout(80)
        size=js("""()=> {
          const out=[];
          // These scores have no stem routes. Check the dormant controls separately.
          const dormant=document.querySelectorAll('#stemToggle,.stemRack button');
          if(dormant.length!==33||[...dormant].some(e=>!e.closest('[hidden]')||e.getClientRects().length))
            throw Error('Expected the stem toggle and both complete racks to be hidden');
          for(const e of document.querySelectorAll('#console button,#top button,.strip,.track,#mix')){
            if(e.matches('#stemToggle,.stemRack button'))continue;
            const r=e.getBoundingClientRect(),b=e.closest('.deck,#master,#top').getBoundingClientRect();
            if(r.left<b.left-1||r.right>b.right+1||r.width<1||r.height<1)out.push(e.className||e.id);
          }
          return {w:innerWidth,h:innerHeight,scroll:document.body.scrollWidth,out};
        }""")
        assert not size['out'] and size['scroll']<=w,size
        sizes.append(size)
        if w==390:shot('CarbonPhone')
    click('#edit')
    shot('CarbonEditor')
    click('[data-view=routing]')
    shot('CarbonRoutes')
    click('[data-view=timeline]')
    click('#ce-next')
    click('#ce-add')
    assert p.input_value('#ce-beat')=='6'
    click('#ce-delete')
    assert p.input_value('#ce-code')==source
    box=p.locator('#ce-plot [data-index="2"]').bounding_box()
    x=box['x']+box['width']/2;y=box['y']+box['height']/2
    p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+19,y+24,steps=6);p.mouse.up()
    drag=p.input_value('#ce-code')
    assert drag!=source and not p.is_disabled('#ce-apply')
    click('#ce-undo')
    assert p.input_value('#ce-code')==source
    click('#ce-redo')
    assert p.input_value('#ce-code')==drag
    click('#ce-reset')
    invalid=source.replace('by: dawn.bass','by: dusk.bass')
    p.fill('#ce-code',invalid)
    p.wait_for_selector('#ce-apply:disabled',state='attached')
    assert p.is_disabled('#ce-apply') and p.is_disabled('#ce-save')
    assert js('mleko.source')==source
    diagnostic=p.inner_text('#ce-message')
    click('#ce-undo')
    click('[data-view=routing]')
    first=p.locator('#ce-routing input').first
    first.fill('0.65');first.press('Enter')
    revised=source.replace('trim: 0.92','trim: 0.65',1)
    assert p.input_value('#ce-code')==revised
    with p.expect_download() as saving:click('#ce-save')
    assert saving.value.path().read_text()==revised
    click('#ce-apply')
    assert js('mleko.plan.decks[0].trim===0.65')
    drop(740,[('Carbon.mleko',source.encode(),'text/plain')])
    wait("v=>studio.open && document.getElementById('ce-code').value===v",arg=source)
    click('#ce-apply')
    assert js('mleko.source')==source
    initial=js('sample()')
    click('#together')
    wait('()=>s(0).time>.25 && s(1).time>.25')
    assert js('starts.length===2 && starts[0].at===starts[1].at')
    live=js('sample()')
    assert live['duckA']+live['duckB']>0 and live['wetA']+live['wetB']>0
    click('#deck1 .sync')
    wait('()=>s(1).rate>1.02')
    p.wait_for_timeout(300)
    synced=js('sample()')
    diff=synced['a']['beat']-synced['b']['beat']
    phase_error=abs(diff-round(diff))
    assert phase_error<.025 and abs(synced['bpmA']-synced['bpmB'])<.0001,(phase_error,synced)
    click('#deck0 .play')
    held=js('[s(0).time,s(1).time]')
    p.wait_for_timeout(260)
    assert js('s(0).time')==held[0] and js('s(1).time')>held[1]+.1
    assert js('sample().duckB===0 && sample().wetA===0')
    click('#deck0 .play')
    slide('#mix',0)
    assert js('sample().gainB===0 && sample().wetB===0')
    slide('#mix',1000)
    assert js('sample().gainA===0 && sample().wetA===0')
    click('#auto')
    assert js('sample().mix>0 && sample().mix<1')
    click('#mute')
    assert js('mleko.transport.volume===0')
    click('#mute')
    assert js('mleko.transport.volume>0')
    click('#motion');assert p.get_attribute('#motion','aria-pressed')=='true'
    click('#motion')
    click('#deck1 .speed')
    assert js('s(1).rate===1')
    click('#deck1 .slower')
    assert js('s(1).rate===0.99')
    click('#deck1 .faster')
    slide('#deck0 .seek',5.1)
    slide('#deck1 .seek',7.55)
    wait('()=>sample().reaction>0 && sample().a.section==="buildup"')
    shot('CarbonLive')
    actual=js('sample()')
    click('#edit')
    live_edit=source.replace('master: dawn','master: dusk').replace('tempo: auto','tempo: 112bpm',1)
    p.fill('#ce-code',live_edit)
    assert p.input_value('#ce-master') in ['dusk','1']
    click('#ce-apply')
    assert js('mleko.plan.master===1 && s(0).playing && s(1).playing && sample().bpmA===112')
    click('#together')
    assert js('!s(0).playing && !s(1).playing')
    click('#edit')
    p.set_input_files('#ce-file',str(root/'Carbon.mleko'))
    wait("v=>document.getElementById('ce-code').value===v",arg=source)
    click('#ce-apply')
    click('#deck1 .cue')
    assert js('s(1).time===0 && s(0).time>5')
    click('#deck0 .loop')
    slide('#deck0 .seek',28.55)
    click('#deck0 .play')
    wait('()=>s(0).playing && s(0).time<2.5')
    click('#deck0 .loop')
    click('#deck1 .play')
    drop(100,[('Silent mono.wav',quiet.getvalue(),'audio/wav')])
    wait("()=>!mleko.busy && mleko.deck(0).name==='Silent mono'")
    assert js('!s(0).playing && s(1).playing && s(1).time>0 && sample().a.energy===0')
    click('#deck1 .play')
    drop(1000,[('Bad audio.mp3',b'not audio','audio/mpeg')])
    wait("()=>!mleko.busy && notice.textContent.includes('could not read')")
    assert js("mleko.deck(1).name==='Last Ride'")
    drop(1000,[('Alternate.mp3',(root/'assets/loop.mp3').read_bytes(),'audio/mpeg')])
    wait("()=>!mleko.busy && mleko.deck(1).name==='Alternate'")
    assert js("mleko.deck(0).name==='Silent mono'")
    drop(300,[('Left.mp3',(root/'assets/loop.mp3').read_bytes(),'audio/mpeg'),
              ('Right.mp3',(root/'assets/last-ride.mp3').read_bytes(),'audio/mpeg')])
    wait("()=>!mleko.busy && mleko.deck(0).name==='Left' && mleko.deck(1).name==='Right'")
    assert js('sample()')==initial
    # A rapid replacement must not allow the earlier decode to publish last.
    p.set_input_files('#deck0 .local',dict(name='one.mp3',mimeType='audio/mpeg',buffer=(root/'assets/last-ride.mp3').read_bytes()))
    p.set_input_files('#deck0 .local',dict(name='two.wav',mimeType='audio/wav',buffer=quiet.getvalue()))
    wait("()=>!mleko.busy && mleko.deck(0).name==='two'")
    p.wait_for_timeout(200)
    assert js("mleko.deck(0).name==='two' && mleko.deck(1).name==='Right'")
    assert not errors and not requests,(errors,requests)
    print(json.dumps(dict(browser=browser.version,offline=True,muted=True,errors=errors,
        requests=requests,sizes=sizes,sectionHandoff=handoff,initial=initial,playing=live,synced=synced,
        fractionalBeatError=phase_error,diagnostic=diagnostic,section=actual,
        checks=['play together','seek','independent pause','rate','beat match','loop',
        'score and routing edits','curve drag','undo/redo','download round trip',
        'rejected self-route','hot apply','manual endpoints','automatic mix','volume',
        'reduce motion','single and paired audio drop','silent WAV','invalid MP3 recovery',
        'overlapping replacements']),indent=2))
