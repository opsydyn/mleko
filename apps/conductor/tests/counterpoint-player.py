"""Offline end-to-end checks for the dedicated Counterpoint instrument."""
import base64, json, re, shutil
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
evidence.mkdir(exist_ok=True)
score=(root/'Counterpoint.mleko').read_text()
errors,requests,sizes=[],[],[]

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),args=['--mute-audio']
) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1440,height=900))
    p.on('pageerror',lambda e:errors.append(str(e.stack or e)))
    p.on('request',lambda r:requests.append(r.url[:100]) if not r.url.startswith('blob:') else None)
    p.set_default_timeout(20000)
    js=p.evaluate; wait=p.wait_for_function; click=p.click
    p.set_content((root/'dist/Carbon-Counterpoint.html').read_text())
    wait('()=>window.mleko && !mleko.busy && mleko.deck(0)?.separated && mleko.deck(1)?.separated')
    js("""()=>{
      window.t=mleko.transport;
      window.cp=()=>mleko.plan.counterpoint;
      window.s=()=>mleko.snapshot().stems;
      window.starts=0;
      const orig=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        starts++;
        return orig.call(this,...args);
      };
    }""")
    assert js('mleko.source')==score
    assert js('cp().enabled && cp().scenes.length===4 && !s().scene && !s().levels.some(Boolean)')
    def shot(name):
        p.mouse.move(1,1)
        p.wait_for_timeout(160)
        p.screenshot(path=str(evidence/('Counterpoint'+name+'.png')),full_page=True)

    def route(i,role):
        return f'.cpCell[data-scene="{i}"][data-role="{role}"]'
    def choice(i,role):
        return f'#ce-scene-grid select[data-scene="{i}"][data-role="{role}"]'
    def set_value(selector,v):
        p.locator(selector).evaluate("""(e,v)=>{
          e.value=v;
          for(const key of ['input','change'])e.dispatchEvent(new Event(key,{bubbles:true}));
        }""",str(v))
    shot('')
    for w in (320,355,356,375,390,412,550,700,701,720,810,838,890,940,941,955,956,995,1061,1151,1180,1181,1251,1371,1391,1440,1728,1440):
        p.set_viewport_size(dict(width=w,height=900 if w>=1300 else 812 if w<=700 else 740))
        p.wait_for_timeout(60)
        size=js("""()=>{
          const out=[];
          for(const e of document.querySelectorAll('main button,#top button,.strip,.track,#mix,.stemRow input')){
            if(!e.offsetWidth)continue;
            const r=e.getBoundingClientRect(),b=e.closest('.deck,#master,#top,#stage,main').getBoundingClientRect();
            if(r.left<b.left-1||r.right>b.right+1||r.width<1||r.height<1)out.push(e.className||e.id);
          }
          for(const el of [intro,clock]){
            const r=el.getBoundingClientRect(),b=locks.getBoundingClientRect();
            if(r.left<b.right && r.right>b.left && r.top<b.bottom && r.bottom>b.top)out.push(el.id);
          }
          return {w:innerWidth,scroll:document.body.scrollWidth,out};
        }""")
        if size['out'] or size['w']!=size['scroll']: print(size,flush=True)
        sizes.append(size)
        if w==390:
            shot('Phone')
            click('.cpHead[data-scene="2"]')
            assert p.input_value('#ce-scene-beat')=='8'
            shot('PhoneEditor')
            click('#ce-close')
    assert all(not s['out'] and s['w']==s['scroll'] for s in sizes),sizes
    assert js('document.body.scrollHeight<=innerHeight')
    # The live grid changes only the requested token, in both directions.
    cell=route(1,'drums')
    click(cell)
    assert js('mleko.source')==score.replace('drums: both','drums: rest')
    click(cell,modifiers=['Shift'])
    assert js('mleko.source')==score
    click('.cpHead[data-scene="1"]')
    assert p.input_value('#ce-scene-beat')=='4'
    assert p.input_value(choice(1,'drums'))=='2'
    shot('Editor')
    p.select_option(choice(1,'drums'),'0')
    set_value('#ce-scene-fade',.75)
    changed=score.replace('4beat, fade: 1beat','4beat, fade: 0.75beat').replace('drums: both','drums: dawn')
    assert p.input_value('#ce-code')==changed
    click('#ce-undo')
    assert 'fade: 1beat' in p.input_value('#ce-code').split('scene(4beat')[1].splitlines()[0]
    click('#ce-redo')
    assert p.input_value('#ce-code')==changed
    click('#ce-scene-add')
    assert p.locator('#ce-scene-grid select').count()==20
    click('#ce-scene-delete')
    assert p.input_value('#ce-code')==changed
    p.fill('#ce-code',changed.replace('fade: 0.75beat','fade: 5beat'))
    assert p.is_disabled('#ce-apply') and js('mleko.source')==score
    edited=changed.replace('harmony: rest','harmony: both')
    p.fill('#ce-code',edited)
    assert p.input_value(choice(1,'harmony'))=='2'
    with p.expect_download() as saved:click('#ce-save')
    assert saved.value.path().read_bytes()==edited.encode()
    click('#ce-apply')
    assert js('mleko.source')==edited
    assert p.text_content(route(1,'harmony'))=='A + B'
    click('#editScenes')
    p.fill('#ce-code',score)
    click('#ce-apply')
    click('#sceneMap')
    assert p.is_visible('#alignment')
    click('#mapClose')
    # Test both playing and sole-deck monitoring, then change master.
    click('#deck0 .play')
    wait('()=>t.rowAt().playA && !t.rowAt().playB && !s().scene && mleko.snapshot().mix===0')
    assert js('s().gains.slice(0,4).every(v=>v===1)')
    click('#deck0 .play')
    click('#deck0 .cue')
    click('#deck1 .sync')
    assert js('mleko.plan.master===1 && cp().scenes[0].sources.join()==="0,1,0,1"')
    assert js('mleko.frameAt(0,2.8).stems.scene.index===1')
    click('#deck0 .sync')
    assert js('mleko.source')==score
    wait("()=>!document.getElementById('notice').textContent")
    click('#together')
    wait('()=>s().scene?.index===0 && s().scene.progress===1')
    # Measure source starts synchronously around the edit so the scheduler
    # cannot append the next tile between the before and after readings.
    current=js("""()=>{
      const head=t.rowAt().timeA, before=starts;
      const cell=document.querySelector('.cpCell[data-scene="0"][data-role="vocals"]');
      const all=[];
      for(let i=0;i<4;i++){
        cell.click();
        all.push(cp().scenes[0].sources[0]);
      }
      const press=k=>document.querySelector('[data-stem="0"] .stem'+k).click();
      press('Mute');
      if(s().gains[0]||s().lights[0])throw Error('Muted route active');
      press('Mute');
      const mix=document.getElementById('mix');
      mix.value=420;mix.dispatchEvent(new Event('input'));
      const toggle=document.getElementById('sceneLock');
      toggle.click();
      if(cp().enabled||s().scene||mleko.snapshot().mix!==.42)throw Error('Bypass');
      toggle.click();
      if(!cp().enabled||!s().scene||mleko.snapshot().mix!==.42)throw Error('Resume');
      document.getElementById('auto').click();
      return {requeued:starts-before,advance:t.rowAt().timeA-head,cycle:all};
    }""")
    assert current['requeued']==0 and current['advance']>=0 and current['cycle']==[1,2,3,0],current
    assert js('mleko.source')==score
    js("document.activeElement.blur()")
    wait('()=>s().scene.index===2 && s().scene.progress===1')
    shot('Live')
    p.keyboard.press('c')
    assert js('!cp().enabled && !s().scene && mleko.snapshot().mix===mleko.snapshot().autoMix')
    p.keyboard.press('c')
    assert js('cp().enabled && s().scene && mleko.snapshot().mix===.5')
    click('#motion')
    wait('()=>!document.querySelector(".cpColumn.current.tracking")')
    click('#motion')
    click('#together')
    assert js('!s().scene && !s().levels.some(Boolean)')
    # Pin a dense arrangement at its final beat. Even the last column of
    # a scrolling grid is editable. A live change must preserve its position.
    lines=[line for line in score.splitlines() if line.strip().startswith('scene(')]
    dense=score.replace('\n'.join(lines),'\n'.join(
        re.sub(r'scene\(\d+beat',f'scene({i}beat',lines[i%4]) for i in range(16)))
    click('#edit')
    p.fill('#ce-code',dense)
    click('#ce-apply')
    assert js('cp().scenes.length===16')
    click(route(15,'vocals'))
    assert js('cp().scenes[15].sources[0]===0')
    click('.cpHead[data-scene="15"]')
    assert p.is_disabled('#ce-scene-add') and p.input_value('#ce-scene-beat')=='15'
    click('#ce-close')
    # Switch to legacy Stems and back. The shorter wire must clear scene state.
    click('#edit')
    p.fill('#ce-code',(root/'Stems.mleko').read_text())
    click('#ce-apply')
    assert p.is_hidden('#sceneRack') and p.is_visible('#handoffLock')
    assert js('!cp() && !mleko.frameAt(1,1).stems.scene')
    click('#edit')
    click('.ce-tabs [data-view="scenes"]')
    click('#ce-scene-enabled')
    assert 'counterpoint(enabled: true)' in p.input_value('#ce-code')
    click('#ce-apply')
    assert js('cp().enabled && !mleko.plan.transition.enabled')
    assert p.is_visible('#sceneRack') and p.is_hidden('#handoffLock')
    click('#edit')
    p.fill('#ce-code',score)
    click('#ce-apply')
    # Drop two files as a user would, in reverse order to exclude cached splits.
    js("""async data=>{
      const transfer=new DataTransfer();
      for(const [i,file] of data.entries()){
        const raw=Uint8Array.from(atob(file),c=>c.charCodeAt(0));
        transfer.items.add(new File([raw],'Swap'+i+'.mp3',{type:'audio/mpeg'}));
      }
      document.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
    }""",[base64.b64encode((root/'assets'/f).read_bytes()).decode()
           for f in ('last-ride.mp3','loop.mp3')])
    wait('()=>!mleko.busy && [0,1].every(i=>mleko.deck(i)?.name==="Swap"+i && mleko.deck(i).separated)')
    assert js('mleko.source')==score
    click('#together')
    wait('()=>s().scene && s().levels.some(v=>v>0)')
    click('#together')
    assert not errors and not requests,(errors,requests)
    report=dict(browser=browser.version,errors=errors,requests=requests,sizes=sizes,
                liveEdits=current,stats=js('t.stats'),droppedFiles=2,roundTripBytes=len(edited.encode()))
    assert not report['stats']['misses'],report
    (evidence/'counterpoint-player.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({**report,'sizes':len(sizes)}))

