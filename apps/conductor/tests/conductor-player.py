"""Offline end-to-end checks for the dedicated Conductor instrument."""
import base64, hashlib, json, shutil
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

root=Path(__file__).resolve().parents[1]
evidence=root/'evidence'
evidence.mkdir(exist_ok=True)
score=(root/'Conductor.mleko').read_text()
errors,requests,sizes=[],[],[]

with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),args=['--mute-audio']
) as browser:
    p=browser.new_page(offline=True, viewport=dict(width=1440,height=900))
    p.on('pageerror',lambda e:errors.append(str(e.stack or e)))
    p.on('request',lambda r:requests.append(r.url[:100]) if not r.url.startswith('blob:') else None)
    p.set_default_timeout(20000)
    js=p.evaluate; wait=p.wait_for_function; click=p.click
    player=(root/'dist/Carbon-Conductor.html').read_bytes()
    p.set_content(player.decode())
    wait('()=>window.mleko && !mleko.busy && mleko.deck(0)?.separated && mleko.deck(1)?.separated')
    js("""()=>{
      window.t=mleko.transport;
      window.cp=()=>mleko.plan.conduct;
      window.s=()=>mleko.snapshot().stems;
      window.matchesDecision=section=>{
        const {conductor:c,scene,lights}=s();
        if(!c||scene.progress!==1||c.section!==section)return false;
        const matches=document.getElementById('conductState').textContent.toLowerCase()===section
          && document.getElementById(c.focus?'readB':'readA').classList.contains('focus');
        const parts=[...document.querySelectorAll('#partChoices button')];
        return matches && parts.length===4 && parts.every((button,k)=>{
          const source=c.sources[k];
          if(Number(button.dataset.pick)!==source)return false;
          return (source===0||source===2||lights[k]===0)
              && (source===1||source===2||lights[4+k]===0);
        });
      };
      window.starts=0;
      const orig=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){
        starts++;
        return orig.call(this,...args);
      };
    }""")
    assert js('mleko.source')==score
    assert js('cp().enabled && cp().rules.length===4 && !s().scene && !s().levels.some(Boolean)')
    def shot(name):
        p.mouse.move(1,1)
        p.wait_for_timeout(160)
        p.screenshot(path=str(evidence/('Conductor'+name+'.png')),full_page=True)

    def choice(i,role):
        return f'#ce-conduct-grid select[data-section="{i}"][data-role="{role}"]'
    shot('')
    for w in (320,355,356,375,390,412,540,550,700,701,720,810,811,838,890,940,941,955,956,995,1061,1151,1180,1181,1251,1371,1391,1728,1440):
        p.set_viewport_size(dict(width=w,height=900 if w>=1300 else 812 if w<=700 else 740))
        p.wait_for_timeout(60)
        size=js("""()=>{
          const out=[];
          for(const e of document.querySelectorAll('main button,#top button,.strip,.track,#mix,.stemRow input,.hw [role=slider],.hw [role=spinbutton],.hw [role=meter]')){
            if(!e.offsetWidth)continue;
            const r=e.getBoundingClientRect(),b=e.closest('.deck,#master,#top,#stage,main').getBoundingClientRect();
            if(r.left<b.left-1||r.right>b.right+1||r.width<1||r.height<1)out.push(e.className||e.id);
          }
          for(const el of [intro]){
            const r=el.getBoundingClientRect(),b=link.getBoundingClientRect();
            if(r.left<b.right && r.right>b.left && r.top<b.bottom && r.bottom>b.top)out.push(el.id);
          }
          for(const b of document.querySelectorAll('#partChoices button,#reading')){
            if(b.scrollWidth>b.clientWidth+1)out.push(b.dataset.role||'reading');
          }
          return {w:innerWidth,scroll:document.body.scrollWidth,out};
        }""")
        if size['out'] or size['w']!=size['scroll']: print(size,flush=True)
        sizes.append(size)
        if w==390:
            shot('Phone')
            click('[data-action="editRules"] button')
            assert p.is_visible('#ce-conduct')
            click('[data-studio-key=section-3] button')
            shot('PhoneEditor')
            click('#ce-close')
    assert all(not s['out'] and s['w']==s['scroll'] for s in sizes),sizes
    assert js('document.body.scrollHeight<=innerHeight')
    assert p.text_content('#conductState')=='Flow'
    vocal='.choice[data-role="vocals"]'
    click(vocal)
    assert js('mleko.source')==score.replace('vocals: auto','vocals: dawn',1)
    click(vocal,modifiers=['Shift'])
    assert js('mleko.source')==score
    click('[data-action="editRules"] button')
    assert p.input_value(choice(3,'bass'))=='5'
    click('[data-studio-key=section-3] button')
    assert p.input_value('#ce-conduct-priority')=='1'
    shot('Editor')
    click('[data-route=conduct-bass-7] [role=button]')
    pad_edit=score.replace('bass: focus','bass: scene')
    code=p.locator('#ce-code')
    expect(code).to_have_value(pad_edit)
    # Use the precision field's normal commit path after the pad strike.
    p.fill('#ce-conduct-fade','0.75')
    p.press('#ce-conduct-fade','Enter')
    changed=pad_edit.replace('every: 2beat, fade: 0.5beat','every: 2beat, fade: 0.75beat')
    expect(code).to_have_value(changed)
    click('#ce-undo')
    expect(code).to_have_value(pad_edit)
    click('#ce-undo')
    expect(code).to_have_value(score)
    expect(p.locator('#ce-undo')).to_be_disabled()
    click('#ce-redo')
    expect(code).to_have_value(pad_edit)
    click('#ce-redo')
    expect(code).to_have_value(changed)
    p.fill('#ce-code',changed.replace('every: 2beat, fade: 0.75beat','every: 2beat, fade: 3beat'))
    assert p.is_disabled('#ce-apply') and p.is_disabled('#ce-save') and js('mleko.source')==score
    edited=changed.replace('vocals: other','vocals: auto').replace('buildup, priority: 0.8','buildup, priority: 0.7')
    p.fill('#ce-code',edited)
    assert p.input_value(choice(3,'vocals'))=='4'
    click('[data-studio-key=section-1] button')
    assert p.input_value('#ce-conduct-priority')=='0.7'
    with p.expect_download() as saved:click('#ce-save')
    assert saved.value.path().read_bytes()==edited.encode()
    click('#ce-apply')
    assert js('mleko.source')==edited
    click('[data-action="editRules"] button')
    p.fill('#ce-code',score)
    click('#ce-apply')
    click('[data-action="sceneMap"] button')
    assert p.is_visible('#alignment')
    click('#mapClose')
    click('#deck0 .hwPlay button')
    wait('()=>t.rowAt().playA && !t.rowAt().playB && !s().conductor && mleko.snapshot().mix===0')
    assert js('s().gains.slice(0,4).every(v=>v===1)')
    click('#deck0 .hwPlay button')
    click('#deck0 .hwCue button')
    click('#deck1 .hwLead button')
    assert js('mleko.plan.master===1 && cp().rules[1].sources.join()==="4,5,3,6"')
    assert js('mleko.frameAt(0,2.8).stems.conductor.at===4')
    click('#deck0 .hwLead button')
    assert js('mleko.source')==score
    wait("()=>!document.getElementById('notice').textContent")
    click('[data-action="together"] button')
    wait('()=>s().conductor?.section==="flow" && s().scene.progress===1')
    current=js("""()=>{
      const head=t.rowAt().timeA, before=starts;
      const cell=document.querySelector('.choice[data-role="vocals"]');
      const all=[];
      for(let i=0;i<8;i++){
        cell.click();
        all.push(cp().rules[0].sources[0]);
      }
      const balance=document.getElementById('mix');
      balance.value=420;balance.dispatchEvent(new Event('input'));
      const toggle=document.getElementById('sceneLock');
      toggle.click();
      if(cp().enabled||!s().scene||s().conductor||mleko.snapshot().mix!==.42)throw Error('Bypass');
      toggle.click();
      if(!cp().enabled||!s().conductor||mleko.snapshot().mix!==.42)throw Error('Resume');
      document.getElementById('auto').click();
      return {requeued:starts-before,advance:t.rowAt().timeA-head,cycle:all};
    }""")
    assert current['requeued']==0 and current['advance']>=0 and current['cycle']==[0,1,2,3,5,6,7,4],current
    assert js('mleko.source')==score
    js("document.activeElement.blur()")
    wait('()=>matchesDecision("buildup")')
    shot('Build')
    wait('()=>matchesDecision("drop")')
    shot('Live')
    wait('()=>matchesDecision("breakdown")')
    shot('Breakdown')
    p.keyboard.press('c')
    assert js('!cp().enabled && s().scene && !s().conductor')
    assert p.is_visible('#sceneGrid')
    p.keyboard.press('c')
    assert js('cp().enabled && s().scene && s().conductor')
    click('#motion')
    wait('()=>!document.querySelector("#partChoices.moving")')
    click('#motion')
    click('[data-action="together"] button')
    assert js('!s().scene && !s().levels.some(Boolean)')
    click('#edit')
    p.fill('#ce-code',(root/'Counterpoint.mleko').read_text())
    click('#ce-apply')
    assert p.is_visible('#sceneGrid') and js('!cp() && !mleko.frameAt(1,1).stems.conductor')
    click('#edit')
    click('.ce-tabs [data-view="conduct"]')
    click('[data-action="ce-conduct-enabled"] button')
    assert 'conduct(every: 2beat' in p.input_value('#ce-code')
    click('#ce-apply')
    assert js('cp().enabled && mleko.plan.counterpoint.enabled')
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
    click('[data-action="together"] button')
    wait('()=>s().conductor && s().levels.some(v=>v>0)')
    click('[data-action="together"] button')
    assert not errors and not requests,(errors,requests)
    report=dict(browser=browser.version,errors=errors,requests=requests,sizes=sizes,
                playerSHA256=hashlib.sha256(player).hexdigest(),undoSteps=2,
                liveEdits=current,stats=js('t.stats'),droppedFiles=2,roundTripBytes=len(edited.encode()))
    assert not report['stats']['misses'],report
    (evidence/'conductor-player.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({**report,'sizes':len(sizes)}))

