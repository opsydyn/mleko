"""Real gestures, preview isolation, marker paging and mobile score controls."""
from pathlib import Path
import hashlib
import json
import shutil
from playwright.sync_api import expect, sync_playwright

root=Path(__file__).resolve().parents[1]
player=(root/'dist/Carbon-Conductor.html').read_bytes()
score=(root/'Conductor.mleko').read_text()
example=(root/'Console.mleko').read_text()
evidence=root/'evidence'
result=dict(playerSHA256=hashlib.sha256(player).hexdigest(),errors=[],requests=[],widths=[],gestures=[])
with sync_playwright() as pw, pw.chromium.launch(executable_path=shutil.which('chromium'),
                                                args=['--mute-audio']) as browser:
    p=browser.new_page(offline=True,viewport=dict(width=1512,height=982),has_touch=True,reduced_motion='reduce')
    result['chromium']=browser.version
    p.on('pageerror',lambda e:result['errors'].append(str(e.stack or e)))
    p.on('request',lambda r:result['requests'].append(r.url[:80]))
    p.set_content(player.decode())
    js=p.evaluate
    p.wait_for_function("()=>document.body.classList.contains('withHardware') && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)")
    session=p.context.new_cdp_session(p)
    p.set_default_timeout(11000)
    def tab(s):
        p.click(f'.ce-tabs [data-view={s}]')
    def key(s):
        return p.locator(f'[data-console-key="{s}"] button')
    def dial(s):
        return p.locator(f'[data-dial="{s}"] [role=slider]')
    def drag(name,dy,touch=False,cancel=False):
        d=dial(name)
        d.scroll_into_view_if_needed()
        box=d.bounding_box()
        x,y=box['x']+box['width']/2,box['y']+box['height']/2
        if touch:
            for i in range(9):
                session.send('Input.dispatchTouchEvent',dict(type='touchStart' if not i else 'touchMove',
                    touchPoints=[dict(x=x,y=y+dy*i/8)]))
            session.send('Input.dispatchTouchEvent',dict(type='touchCancel' if cancel else 'touchEnd',touchPoints=[]))
        else:
            p.mouse.move(x,y)
            p.mouse.down()
            p.mouse.move(x,y+dy,steps=12)
            p.mouse.up()
        result['gestures'].append([name,dy,touch,cancel])
    code=p.locator('#ce-code')
    undo=p.locator('#ce-undo')
    p.click('#edit')
    tab('handoff')
    expect(code).to_have_value(score)
    expect(undo).to_be_disabled()
    expect(dial('handoff-duration')).to_have_attribute('aria-valuenow','16')
    dial('handoff-duration').press('ArrowDown')
    prepared=code.input_value()
    assert 'duration: 15beat' in prepared and 'enabled: false' in prepared and 'counterpoint(enabled: true)' in prepared
    assert js('mleko.source')==score
    undo.click()
    expect(code).to_have_value(score)
    key('handoff-onResolve').click()
    assert 'transition(dawn' in code.input_value() and 'on transition.resolve' not in code.input_value()
    undo.click()
    expect(code).to_have_value(score)
    tab('phrases')
    drag('pair-drop',40)
    expect(code).to_have_value(score.replace('pair(drop, weight: 1)','pair(drop, weight: 0.8)'))
    undo.click()
    expect(code).to_have_value(score)
    expect(undo).to_be_disabled()
    key('cue-kind-drop').tap()
    p.fill('#console-cue-beat','31')
    key('cue-add').click()
    assert 'cue(dawn.drop, at: 31beat)' in code.input_value(), 'Immediate add skipped a typed beat'
    undo.click()
    expect(code).to_have_value(score)
    # List order is the authored order, independent of sorting on the audio clock.
    for bank,kind,statement in [('phrases','cue','cue(dawn.drop, at: {}beat)'),
                                ('harmony','key','key(dawn, at: {}beat, value: D_minor)')]:
        tab(bank)
        lines=''.join('    '+statement.format(63-i)+'\n' for i in range(64))
        many=score.replace('    # Keep a fixed',lines+'    # Keep a fixed')
        code.fill(many)
        expect(key(kind+'-add')).to_be_disabled()
        key(kind+'-recall-63').click()
        expect(p.locator('#console-'+kind+'-beat')).to_have_value('0')
        key(kind+'-plus').click()
        expect(code).to_have_value(many)
        expect(p.locator('#console-'+kind+'-beat')).to_have_value('0')
        key(kind+'-remove').click()
        expect(code).to_have_value(many.replace('    '+statement.format(0)+'\n',''))
        key(kind+'-prev').click()
        key(kind+'-recall-48').click()
        expect(p.locator('#console-'+kind+'-beat')).to_have_value('15')
        code.fill(score)
    result['capacity']=64
    with p.expect_file_chooser() as incoming:
        p.click('#ce-open')
    incoming.value.set_files(root/'Console.mleko')
    expect(code).to_have_value(example)
    expect(p.locator('#ce-apply')).to_be_enabled()
    for w in (1512,1280,1060,940,836,835,540,420,390,360,320):
        p.set_viewport_size(dict(width=w,height=982 if w>1200 else 844))
        for bank in ('phrases','harmony','handoff'):
            tab(bank)
            if w==1512:
                if bank=='phrases':key('cue-recall-1').click()
                if bank=='harmony':key('key-recall-0').click()
            p.mouse.move(1,1)
            p.wait_for_timeout(100)
            problems=js("""()=>{
              const dialog=document.getElementById('studio');
              const rack=dialog.querySelector('fieldset:not([hidden]) .stRack');
              return [dialog,rack,...rack.querySelectorAll('.stDial,.stKey,.stLabel,button,button span:last-child,.bankKeys,.markerTop')]
                .filter(n=>n.offsetWidth && (n.scrollWidth>n.clientWidth+2 || (n.tagName==='BUTTON' && (n.offsetWidth<24 || n.offsetHeight<24))))
                .map(n=>[n.textContent.slice(0,32),n.scrollWidth,n.clientWidth,n.offsetHeight]);
            }""")
            assert not problems,(w,bank,problems)
            if w in (1512,390):
                p.screenshot(path=str(evidence/('ConductorConsole'+bank.title()+('Phone' if w==390 else '')+'.png')))
        result['widths'].append(w)
    tab('source')
    expect(code).to_have_value(example)
    tab('harmony')
    key('key-note-Gb').tap()
    expect(code).to_have_value(example.replace('A_minor','Gb_minor'))
    undo.tap()
    expect(code).to_have_value(example)
    tab('handoff')
    drag('handoff-scatter',40,True,True)
    expect(dial('handoff-scatter')).to_have_attribute('aria-valuenow','0.85')
    expect(code).to_have_value(example)
    # No extra delay between releasing the dial and tapping Undo.
    for _ in range(6):
        drag('handoff-scatter',40,True)
        expect(code).to_have_value(example.replace('scatter: 0.85','scatter: 0.65'))
        undo.tap()
        expect(code).to_have_value(example)
        expect(dial('handoff-scatter')).to_have_attribute('aria-valuenow','0.85')
    p.set_viewport_size(dict(width=1512,height=982))
    tab('phrases')
    code.evaluate("""e=>{let i=e.value.indexOf('cue(dusk.drop')+5;e.focus();e.setSelectionRange(i,i);
                        e.dispatchEvent(new Event('keyup'))}""")
    expect(key('cue-recall-2')).to_have_attribute('aria-pressed','true')
    p.click('#ce-apply')
    assert js('mleko.source')==example
    assert js('mleko.plan.transition.enabled && !mleko.plan.counterpoint.enabled')
    p.click('#phraseBar')
    cue=p.locator('.inspectorCue button').first
    expect(cue).to_have_accessible_name('Cue mix')
    cue.click()
    result['pair']=js('()=>{const h=mleko.snapshot().handoff;return [h.pair.leader,h.pair.follower]}')
    assert result['pair']==[31,44],result
    play=p.locator('[data-action="together"] button')
    play.click()
    p.wait_for_function("()=>mleko.snapshot().handoff.phase==='mixing' && mleko.snapshot().handoff.progress>0.1")
    result['transfer']=js("""async()=>{
      const samples=[];
      const t=mleko.transport;
      const start=performance.now();
      do{
        const {progress,phase,leader,mix}=mleko.snapshot().handoff;
        samples.push({progress,phase,leader,mix});
        if(phase==='landed')break;
        await new Promise(done=>setTimeout(done,100));
      }while(performance.now()-start<15000);
      return {first:samples[0],last:samples.at(-1),count:samples.length,
        monotonic:samples.every((v,i)=>!i||v.progress>=samples[i-1].progress&&v.mix>=samples[i-1].mix),
        stats:t.stats};
    }""")
    play.click()
    transfer=result['transfer']
    assert transfer['first']['leader']==0 and transfer['first']['phase']=='mixing',transfer
    assert transfer['last']==dict(phase='landed',leader=1,mix=1,progress=1),transfer
    assert transfer['monotonic'] and not transfer['stats']['misses'],transfer
    assert not result['errors'] and not result['requests'],result
(evidence/'conductor-banks.json').write_text(json.dumps(result,indent=2)+'\n')
print(result)
