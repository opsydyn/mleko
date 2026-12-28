"""Exercise the real pads and knobs by hand gestures and through the draft."""
from pathlib import Path
import hashlib
import json
import shutil
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
evidence = root/'evidence'
evidence.mkdir(exist_ok=True)
score = (root/'Conductor.mleko').read_text()
player = (root/'dist/Carbon-Conductor.html').read_bytes()
result = dict(playerSHA256=hashlib.sha256(player).hexdigest(), errors=[], requests=[], widths=[])
with sync_playwright() as pw, pw.chromium.launch(
    executable_path=shutil.which('chromium'),args=['--mute-audio']
) as browser:
    result['chromium']=browser.version
    page=browser.new_page(offline=True,viewport=dict(width=1512,height=982),
                          reduced_motion='reduce',has_touch=True)
    page.set_default_timeout(20000)
    page.on('pageerror',lambda e:result['errors'].append(str(e.stack or e)))
    page.on('request',lambda r:result['requests'].append(r.url[:120]))
    page.set_content(player.decode())
    js=page.evaluate
    page.wait_for_function("""()=>document.body.classList.contains('withHardware') &&
        window.mleko && !mleko.busy && [0,1].every(i=>mleko.deck(i)?.separated)""")
    session=page.context.new_cdp_session(page)
    code=page.locator('#ce-code')
    def key(name):
        return page.locator(f'[data-studio-key="{name}"] button')
    def tab(name):
        page.click(f'.ce-tabs [data-view="{name}"]')
    def pad(path):
        return page.locator(f'[data-route="{path}"] [role=button]')
    def wheel(name):
        return page.locator(f'[data-dial="{name}"] [role=slider]')
    def capture(name):
        page.mouse.move(0,0)
        page.wait_for_timeout(150)
        page.screenshot(path=str(evidence/('ConductorStudio'+name+'.png')))
    def drag(control, distance, touch=False, cancel=False):
        control.scroll_into_view_if_needed()
        box=control.bounding_box()
        x,y=box['x']+box['width']/2,box['y']+box['height']/2
        if touch:
            for i in range(9):
                session.send('Input.dispatchTouchEvent',dict(
                    type='touchStart' if not i else 'touchMove',
                    touchPoints=[dict(x=x,y=y+distance*i/8)]))
            session.send('Input.dispatchTouchEvent',dict(
                type='touchCancel' if cancel else 'touchEnd',touchPoints=[]))
        else:
            page.mouse.move(x,y)
            page.mouse.down()
            page.mouse.move(x,y+distance,steps=12)
            page.mouse.up()
    page.click('#edit')
    # Multiple pointer moves should produce just one undo entry.
    tab('stems')
    drag(wheel('stem-gain'),40)
    expect(code).to_have_value(score.replace('stem(dawn.vocals, gain: 1','stem(dawn.vocals, gain: 0.8'))
    page.click('#ce-undo')
    expect(code).to_have_value(score)
    expect(page.locator('#ce-undo')).to_be_disabled()
    key('stem-role-harmony').click()
    expect(page.locator('[data-send="4"] [role=button]')).to_have_attribute('aria-pressed','true')
    capture('Stems')
    tab('scenes')
    key('scene-1').press('Enter')
    pad('scene-vocals-0').focus()
    page.keyboard.press('ArrowRight')
    expect(pad('scene-vocals-1')).to_be_focused()
    page.keyboard.press('ArrowDown')
    expect(pad('scene-drums-1')).to_be_focused()
    expect(code).to_have_value(score)
    capture('Scenes')
    tab('conduct')
    key('section-3').click()
    capture('Adaptive')
    tab('routing')
    drag(page.locator('[data-route-dial=trim] [role=slider]').first,40)
    expect(code).to_have_value(score.replace('ink: ice, trim: 0.92','ink: ice, trim: 0.72'))
    page.click('#ce-undo')
    expect(code).to_have_value(score)
    page.locator('[data-route-dial=depth]').first.evaluate(
        "e=>e.closest('.ce-controls').scrollTop=e.closest('.ce-fields').offsetTop-140")
    capture('Routing')
    tab('timeline')
    key('key-next').click()
    capture('Timeline')
    tab('scenes')
    for _ in range(12):
        longest=js("""()=>{
            const strips=Array.from(document.getElementById('ce-scene-strip').children,
                s=>parseFloat(s.style.width));
            return strips.indexOf(Math.max(...strips));
        }""")
        key('scene-'+str(longest)).click()
        key('scene-add').click()
    expect(key('scene-add')).to_be_disabled()
    expect(key('scene-15')).to_be_visible()
    assert code.input_value().count('    scene(')==16
    result['scenes']=16
    code.fill(score)
    expect(key('scene-4')).to_be_hidden()

    # Check every bank after layout transitions, including the change
    # between the single-panel and side-by-side editor.
    for w in (1512,1280,1024,960,836,835,540,420,390,360,320):
        page.set_viewport_size(dict(width=w,height=844 if w<836 else 900))
        for view in ('timeline','routing','stems','scenes','conduct'):
            tab(view)
            page.wait_for_timeout(55)
            violations=js("""()=>{
              const editor=document.getElementById('studio');
              const rack=editor.querySelector('fieldset:not([hidden])');
              const issues=[];
              for(const el of [editor,rack,...rack.querySelectorAll('.stKey button,.stMatrix,.stMotion,.stSendGrid,.routeSignals')]){
                if(el.clientWidth && el.scrollWidth>el.clientWidth+2)
                  issues.push([el.id||el.ariaLabel||el.className,el.clientWidth,el.scrollWidth]);
              }
              const pads=[...rack.querySelectorAll('.stPad')].filter(p=>p.offsetWidth);
              for(const p of pads)if(p.offsetWidth<24)issues.push([p.dataset.route,p.offsetWidth]);
              return issues;
            }""")
            assert not violations,(w,view,violations)
            if w==390 and view=='stems':capture('PhoneStems')
            if w==390 and view=='conduct':capture('Phone')
        result['widths'].append(w)
    page.set_viewport_size(dict(width=390,height=844))
    tab('conduct')
    key('section-3').tap()
    pad('conduct-bass-5').focus()
    page.keyboard.press('ArrowDown')
    expect(pad('conduct-bass-6')).to_be_focused()
    pad('conduct-bass-7').tap()
    draft=score.replace('bass: focus','bass: scene')
    expect(code).to_have_value(draft)
    drag(wheel('conduct-priority'),40,True,True)
    expect(code).to_have_value(draft)
    expect(wheel('conduct-priority')).to_have_attribute('aria-valuenow','1')
    drag(wheel('conduct-priority'),40,True)
    expect(code).to_have_value(draft.replace('drop, priority: 1','drop, priority: 0.8'))
    result['touchPriority']=float(wheel('conduct-priority').get_attribute('aria-valuenow'))
    page.click('#ce-undo')
    expect(code).to_have_value(draft)
    page.click('#ce-close')
    assert js('mleko.source')==score
    page.set_viewport_size(dict(width=1440,height=900))
    page.click('[data-action=together] button')
    page.wait_for_function('()=>mleko.transport.state(0).time>.5 && mleko.transport.rowAt().reason==="locked"')
    page.click('[data-action=editRules] button')
    expect(code).to_have_value(score)
    key('section-3').click()
    pad('conduct-bass-7').click()
    expect(code).to_have_value(draft)
    assert js('mleko.source')==score
    page.click('#ce-apply')
    assert js('mleko.source')==draft
    page.wait_for_function('()=>mleko.transport.state(0).time>1 && mleko.transport.rowAt().reason==="locked"')
    page.click('[data-action=together] button')
    result['stats']=js('mleko.transport.stats')
    assert not result['stats']['misses'] and not result['requests'] and not result['errors'], result
(evidence/'conductor-surface.json').write_text(json.dumps(result,indent=2)+'\n')
print(result)
